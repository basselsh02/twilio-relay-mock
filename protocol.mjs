// Conversation Relay protocol types, kept in one place so the server, the mock
// caller and the tests all agree on the exact shapes Twilio documents.
// Source: https://www.twilio.com/docs/voice/conversationrelay/websocket-messages

export const INBOUND_TYPES = ['setup', 'prompt', 'dtmf', 'interrupt', 'info', 'error'];
export const OUTBOUND_TYPES = ['text', 'play', 'sendDigits', 'language', 'config', 'hints', 'end'];

export class ProtocolError extends Error {
  constructor(message, code = 64107) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
  }
}

// What Twilio sends us. Returns a normalised object or throws ProtocolError.
export function parseInbound(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    throw new ProtocolError('message is not JSON');
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    throw new ProtocolError('message must be a JSON object');
  }
  if (!INBOUND_TYPES.includes(msg.type)) {
    throw new ProtocolError(`unknown inbound type: ${JSON.stringify(msg.type)}`);
  }
  if (msg.type === 'setup') {
    if (typeof msg.sessionId !== 'string' || msg.sessionId.length === 0) {
      throw new ProtocolError('setup requires a sessionId');
    }
    return { ...msg, customParameters: msg.customParameters ?? {} };
  }
  if (msg.type === 'prompt') {
    if (typeof msg.voicePrompt !== 'string') {
      throw new ProtocolError('prompt requires a voicePrompt string');
    }
    return { ...msg, last: msg.last === true };
  }
  return msg;
}

// What we send to Twilio. Validated so a malformed message fails here rather
// than as error 64107 mid-call.
export function textToken(token, last = false, extra = {}) {
  if (typeof token !== 'string') throw new ProtocolError('token must be a string');
  if (token === '') throw new ProtocolError('text token cannot be empty');
  const msg = { type: 'text', token, last };
  if (extra.lang !== undefined) msg.lang = extra.lang;
  if (extra.interruptible !== undefined) msg.interruptible = extra.interruptible;
  if (extra.preemptible !== undefined) msg.preemptible = extra.preemptible;
  return msg;
}

export function endSession(handoffData) {
  const msg = { type: 'end' };
  if (handoffData !== undefined) {
    if (typeof handoffData !== 'string') {
      throw new ProtocolError('handoffData must be a JSON-encoded string');
    }
    msg.handoffData = handoffData;
  }
  return msg;
}

export function validateOutbound(msg) {
  if (!msg || typeof msg !== 'object') throw new ProtocolError('outbound message must be an object');
  if (!OUTBOUND_TYPES.includes(msg.type)) throw new ProtocolError(`unknown outbound type: ${msg.type}`);
  if (msg.type === 'text') {
    if (typeof msg.token !== 'string') throw new ProtocolError('text requires a token string');
    if (msg.token === '') throw new ProtocolError('text token cannot be empty');
  }
  if (msg.type === 'end' && msg.handoffData !== undefined && typeof msg.handoffData !== 'string') {
    throw new ProtocolError('handoffData must be a JSON-encoded string');
  }
  return msg;
}
