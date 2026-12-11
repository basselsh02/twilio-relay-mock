// The agent side of the call. Deliberately dumb and offline: it exists so the
// relay plumbing can be exercised without a Twilio account or a model API key.
// A real agent implements the same interface: reply({ text, session }) returns
// a string (or an async iterable of string chunks) to speak back.
//
// Nothing here is the product. Swapping this module for a model call is the
// whole point of keeping it behind an interface.

export function createRuleAgent() {
  const openings = [
    'You have reached the harbourmaster line. State your business.',
  ];

  return {
    name: 'rule-agent',
    greeting() {
      return openings[0];
    },
    async reply({ text }) {
      const t = (text || '').toLowerCase();
      if (/\b(bye|goodbye|that is all|that's all|nothing else)\b/.test(t)) {
        return { text: 'Fair winds.', end: true };
      }
      if (/\b(weather|wind|tide|forecast)\b/.test(t)) {
        return { text: 'Wind north east, four knots, tide turning at six.' };
      }
      if (/\b(who are you|what are you|your name)\b/.test(t)) {
        return { text: 'I am the harbourmaster, or what is left of him.' };
      }
      if (t.trim().length === 0) {
        return { text: 'Say again? The line is quiet.' };
      }
      return { text: 'Noted. What else do you need?' };
    },
  };
}
