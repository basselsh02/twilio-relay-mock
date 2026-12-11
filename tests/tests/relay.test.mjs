import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseInbound,
  textToken,
  endSession,
  validateOutbound,
  ProtocolError,
} from '../protocol.mjs';
import { createRelayServer } from '../server.mjs';
import { createRuleAgent } from '../agent.mjs';
import { runMockCall } from '../mock-caller.mjs';

test('setup message needs a sessionId', () => {
  assert.throws(() => parseInbound(JSON.stringify({ type: 'setup' })), ProtocolError);
  const parsed = parseInbound(JSON.stringify({ type: 'setup', sessionId: 'VX1' }));
  assert.equal(parsed.sessionId, 'VX1');
  assert.deepEqual(parsed.customParameters, {});
});

test('prompt defaults last to false and rejects a missing voicePrompt', () => {
  const parsed = parseInbound(JSON.stringify({ type: 'prompt', voicePrompt: 'hi' }));
  assert.equal(parsed.last, false);
  assert.throws(() => parseInbound(JSON.stringify({ type: 'prompt' })), ProtocolError);
});

test('unknown types and non-JSON are rejected', () => {
  assert.throws(() => parseInbound('not json'), ProtocolError);
  assert.throws(() => parseInbound(JSON.stringify({ type: 'nope' })), ProtocolError);
});

test('outbound text tokens are validated', () => {
  assert.deepEqual(textToken('hello ', true), { type: 'text', token: 'hello ', last: true });
  assert.throws(() => textToken(''), ProtocolError);
  assert.throws(() => validateOutbound({ type: 'text' }), ProtocolError);
  assert.throws(() => validateOutbound({ type: 'bogus' }), ProtocolError);
  assert.deepEqual(endSession(), { type: 'end' });
  assert.throws(() => endSession({ reason: 'x' }), ProtocolError);
});

test('a full mock call gets a greeting and an answer per turn', async () => {
  const server = createRelayServer({ agent: createRuleAgent() });
  const port = await server.ready;
  const { heard } = await runMockCall(`ws://127.0.0.1:${port}`, {
    turns: ['Hello?', 'What is the tide doing tonight?'],
    quiet: true,
  });
  await server.close();
  assert.equal(heard.length, 3, `expected greeting plus two replies, got ${JSON.stringify(heard)}`);
  assert.match(heard[0], /harbourmaster/i);
  assert.match(heard[2], /tide/i);
});

test('the agent can end the session', async () => {
  const server = createRelayServer({ agent: createRuleAgent() });
  const port = await server.ready;
  const { heard, closed } = await runMockCall(`ws://127.0.0.1:${port}`, {
    turns: ['That is all, thank you.'],
    quiet: true,
  });
  await server.close();
  assert.ok(heard.some((line) => /fair winds/i.test(line)), JSON.stringify(heard));
  assert.equal(closed, true);
});

test('a partial prompt does not trigger a reply', async () => {
  const seen = [];
  const agent = {
    greeting: () => 'hello',
    async reply({ text }) {
      seen.push(text);
      return { text: 'ok' };
    },
  };
  const server = createRelayServer({ agent });
  const port = await server.ready;
  const ws = new (await import('ws')).WebSocket(`ws://127.0.0.1:${port}`);
  await new Promise((resolve) => ws.once('open', resolve));
  ws.send(JSON.stringify({ type: 'setup', sessionId: 'VX2' }));
  ws.send(JSON.stringify({ type: 'prompt', voicePrompt: 'half a sent', last: false }));
  await new Promise((r) => setTimeout(r, 80));
  ws.send(JSON.stringify({ type: 'prompt', voicePrompt: 'half a sentence', last: true }));
  await new Promise((r) => setTimeout(r, 120));
  ws.close();
  await server.close();
  assert.deepEqual(seen, ['half a sentence']);
});
