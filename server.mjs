// A WebSocket server that speaks the Twilio Conversation Relay protocol.
//
// Twilio connects to this URL when a call reaches the <ConversationRelay> noun.
// It sends a setup message, then a prompt for each finished caller turn, and we
// answer with text tokens that it turns into speech. See protocol.mjs for the
// exact shapes and the doc link.
//
// What is real here: the message contract, turn handling, interruption, the end
// of session, and error reporting. What is not: speech to text, text to speech
// and the phone line itself. Those live on Twilio's side and only exist once
// there is an account. That is the seam this harness is built around.

import { WebSocketServer } from 'ws';
import {
  ProtocolError,
  parseInbound,
  textToken,
  endSession,
  validateOutbound,
} from './protocol.mjs';

const MAX_CONSECUTIVE_MALFORMED = 10;

function chunkWords(sentence) {
  // Conversation Relay prefers small tokens arriving early over one big blob,
  // because it starts speaking on the first one.
  return sentence.match(/\S+\s*/g) ?? [];
}

export function createRelayServer({ agent, port = 0, log = () => {} } = {}) {
  if (!agent) throw new Error('createRelayServer needs an agent');
  const wss = new WebSocketServer({ port });
  const sessions = new Map();

  wss.on('connection', (ws) => {
    const state = {
      session: null,
      speaking: false,
      interrupted: false,
      malformed: 0,
      turns: [],
    };
    ws.on('message', async (data) => {
      let msg;
      try {
        msg = parseInbound(data.toString());
        state.malformed = 0;
      } catch (err) {
        state.malformed += 1;
        log('bad message', err.message);
        send(ws, { type: 'error', description: err.message, code: err.code ?? 64107 });
        if (state.malformed >= MAX_CONSECUTIVE_MALFORMED) {
          ws.close(1007, 'Too many consecutive malformed messages');
        }
        return;
      }

      if (msg.type === 'setup') {
        state.session = msg;
        sessions.set(msg.sessionId, state);
        log('setup', msg.sessionId, msg.direction);
        if (typeof agent.greeting === 'function') {
          await speak(ws, state, agent.greeting());
        }
        return;
      }

      if (msg.type === 'interrupt') {
        // Twilio tells us how much of our speech the caller heard before cutting in.
        state.interrupted = true;
        state.speaking = false;
        log('interrupt', msg.utteranceUntilInterrupt);
        return;
      }

      if (msg.type === 'prompt') {
        if (!state.session) {
          send(ws, { type: 'error', description: 'prompt before setup' });
          return;
        }
        state.turns.push({ text: msg.voicePrompt, last: msg.last });
        if (!msg.last) return; // a partial transcript is not a turn yet
        state.interrupted = false;
        const result = await agent.reply({ text: msg.voicePrompt, session: state.session });
        const replyText = typeof result === 'string' ? result : result.text;
        if (replyText) await speak(ws, state, replyText);
        if (result && result.end) {
          send(ws, endSession(JSON.stringify({ reason: 'agent-ended' })));
          ws.close(1000, 'session ended by agent');
        }
        return;
      }

      if (msg.type === 'dtmf') {
        log('dtmf', msg.digit);
        return;
      }
      log('info', msg.name ?? msg.type);
    });

    ws.on('close', () => {
      if (state.session) sessions.delete(state.session.sessionId);
    });
  });

  async function speak(ws, state, sentence) {
    const tokens = chunkWords(sentence);
    state.speaking = true;
    for (let i = 0; i < tokens.length; i += 1) {
      if (state.interrupted) return;
      const isLast = i === tokens.length - 1;
      send(ws, textToken(tokens[i], isLast));
    }
    state.speaking = false;
  }

  function send(ws, msg) {
    validateOutbound(msg);
    ws.send(JSON.stringify(msg));
  }

  return {
    wss,
    sessions,
    get port() {
      return wss.address().port;
    },
    ready: new Promise((resolve) => wss.once('listening', () => resolve(wss.address().port))),
    close() {
      return new Promise((resolve) => wss.close(resolve));
    },
  };
}

export { ProtocolError };
