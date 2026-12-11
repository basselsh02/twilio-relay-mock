// Stands in for Twilio: connects to the relay server, sends a setup message and
// a few caller turns, prints what the agent says back.
//
//   node mock-caller.mjs                # starts its own server on a free port
//   node mock-caller.mjs --url ws://... # talk to a server that is already up
//
// This is the whole point of the harness: the call flow can be exercised
// without a Twilio account, a phone number or a card.

import { WebSocket } from 'ws';
import { createRelayServer } from './server.mjs';
import { createRuleAgent } from './agent.mjs';

const SETUP = {
  type: 'setup',
  sessionId: 'VXmock0000000000000000000000000001',
  accountSid: 'ACmock00000000000000000000000000',
  callSid: 'CAmock0000000000000000000000000000',
  from: '+15550000001',
  to: '+15550000002',
  callType: 'PSTN',
  direction: 'inbound',
  callStatus: 'RINGING',
  customParameters: {},
};

const CALLER_TURNS = [
  'Hello? Is this the harbourmaster?',
  'What is the tide doing tonight?',
  'Who are you exactly?',
  'That is all, thank you.',
];

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runMockCall(url, { turns = CALLER_TURNS, quiet = false } = {}) {
  const ws = new WebSocket(url);
  const heard = [];
  let pending = [];
  let closed = false;

  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === 'text') {
      pending.push(msg.token);
      if (msg.last) {
        const line = pending.join('');
        pending = [];
        heard.push(line);
        if (!quiet) console.log(`agent: ${line}`);
      }
      return;
    }
    if (!quiet) console.log(`agent (${msg.type}): ${msg.description ?? msg.handoffData ?? ''}`);
  });

  ws.on('close', () => {
    closed = true;
  });

  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });

  ws.send(JSON.stringify(SETUP));
  await delay(50);

  for (const turn of turns) {
    if (closed) break;
    if (!quiet) console.log(`caller: ${turn}`);
    ws.send(JSON.stringify({ type: 'prompt', voicePrompt: turn, last: true }));
    await delay(80);
  }

  await delay(80);
  if (ws.readyState === ws.OPEN) ws.close();
  return { heard, closed };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (isMain) {
  const urlFlag = process.argv.indexOf('--url');
  if (urlFlag !== -1) {
    await runMockCall(process.argv[urlFlag + 1]);
  } else {
    const server = createRelayServer({ agent: createRuleAgent(), log: () => {} });
    const port = await server.ready;
    console.log(`relay server listening on ws://127.0.0.1:${port}`);
    await runMockCall(`ws://127.0.0.1:${port}`);
    await server.close();
  }
}
