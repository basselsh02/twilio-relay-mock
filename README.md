# Twilio Conversation Relay, offline

A small local harness for the [Twilio Conversation Relay](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages)
protocol: a WebSocket server that speaks it, a mock caller that drives a
scripted call through it, and tests. It runs with no Twilio account, no phone
number, no card and no network.

The point is to get the call plumbing right, and to have it already working the
day an account exists.

## What it does

- A WebSocket server that implements the relay message contract in both
  directions: `setup`, `prompt`, `dtmf`, `interrupt`, `info` and `error` in;
  `text`, `play`, `sendDigits`, `language`, `config`, `hints` and `end` out.
- Turn handling: a partial transcript (`last: false`) is held, a finished turn
  (`last: true`) gets exactly one reply.
- Interruption: an `interrupt` message stops the reply that is being spoken.
- Outbound messages are validated before they are sent, so a malformed message
  fails here instead of as a protocol error mid-call. Ten consecutive malformed
  inbound messages close the socket.
- A mock caller that stands in for Twilio, drives a few turns and prints the
  call as a transcript.
- 7 tests covering the message shapes and a full call end to end.

## What it is not

- Not a production Twilio integration. There is no Twilio account, phone
  number or card behind it, and nothing here has been run against Twilio.
- No speech to text, text to speech or telephony. Those are Twilio's side: in
  production Twilio connects to this same URL from a `<ConversationRelay>`
  TwiML noun, sends `setup`, then one `prompt` per finished caller turn, and
  speaks the `text` tokens that come back.
- The agent is a rule-based stub (`agent.mjs`) with no model call behind it.
  That is deliberate: it keeps the protocol separate from the conversation, so
  a real agent is a drop-in replacement for one object with a `greeting()` and
  an async `reply({ text, session })` returning `{ text, end? }`.

## Run it

```
npm install
npm test          # 7 tests
npm run mock      # a scripted call, printed as a transcript
```

`npm run mock` prints something like:

```
relay server listening on ws://127.0.0.1:44145
agent: You have reached the harbourmaster line. State your business.
caller: Hello? Is this the harbourmaster?
agent: Noted. What else do you need?
caller: What is the tide doing tonight?
agent: Wind north east, four knots, tide turning at six.
caller: Who are you exactly?
agent: I am the harbourmaster, or what is left of him.
caller: That is all, thank you.
agent: Fair winds.
agent (end): {"reason":"agent-ended"}
```

The mock caller can also point at a server you started yourself:

```
node mock-caller.mjs --url ws://127.0.0.1:8080
```

Tested on Node 22.

## What the tests cover

- `setup` is rejected without a `sessionId`, and `customParameters` defaults to
  an empty object.
- `prompt` is rejected without `voicePrompt`, and `last` defaults to `false`.
- Non-JSON input and unknown message types are rejected.
- Outbound `text` tokens are validated (no empty tokens), unknown outbound
  types are rejected, and `end` refuses a non-string `handoffData`.
- A full mock call over a real socket: a greeting plus one reply per turn.
- The agent can end the session, and the socket closes.
- A partial prompt (`last: false`) does not trigger a reply; only the finished
  turn does.

## Files

- `protocol.mjs` the message shapes, inbound parsing and outbound validation
- `server.mjs` the relay server: one session per WebSocket, turns, interrupts, end of session
- `agent.mjs` the stub agent
- `mock-caller.mjs` plays Twilio's part against a server, locally or at a URL
- `tests/relay.test.mjs` protocol and end-to-end call tests

## Protocol reference

Twilio documents the message shapes at
https://www.twilio.com/docs/voice/conversationrelay/websocket-messages

Inbound: `setup`, `prompt` (`voicePrompt`, `last`), `dtmf`, `interrupt`
(`utteranceUntilInterrupt`, `durationUntilInterruptMs`), `info`, `error`.
Outbound: `text` (`token`, `last`, optional `lang`, `interruptible`,
`preemptible`), `play`, `sendDigits`, `language`, `config`, `hints`, `end`
(optional `handoffData`, a JSON-encoded string).

## Licence

MIT. See `LICENSE`.
