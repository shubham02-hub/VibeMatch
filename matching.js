// Compatibility engine. Traits are Big Five scores on a 1–5 scale (BFI-10).
// Logic: similar on values-type traits (Openness, Agreeableness, Conscientiousness),
// a small gap on Extraversion (one talks a bit more, one listens a bit more),
// and lower combined Neuroticism = calmer chats. Same chat intent is the strongest filter.

const WEIGHTS = { O: 0.25, A: 0.20, C: 0.15, E: 0.20, N: 0.20 };

function compatibility(p1, p2) {
  const a = p1.traits, b = p2.traits;
  const parts = {
    O: 1 - Math.abs(a.O - b.O) / 4,
    A: 1 - Math.abs(a.A - b.A) / 4,
    C: 1 - Math.abs(a.C - b.C) / 4,
    E: 1 - Math.min(Math.abs(Math.abs(a.E - b.E) - 1), 3) / 3, // ideal gap = 1 point
    N: 1 - (a.N + b.N - 2) / 8,
  };
  let base = 0;
  for (const k in WEIGHTS) base += WEIGHTS[k] * parts[k];
  base *= 100;

  const sameIntent = p1.intent === p2.intent;
  const score = Math.round(Math.max(0, Math.min(100, sameIntent ? base * 0.85 + 15 : base * 0.85 - 10)));

  const reasons = [];
  if (sameIntent) reasons.push(`You both want: ${p1.intent}`);
  if (parts.O >= 0.8) reasons.push(a.O >= 3.5 && b.O >= 3.5 ? 'Both curious and imaginative' : 'Similar taste for new ideas');
  if (parts.A >= 0.8) reasons.push(a.A >= 3.5 && b.A >= 3.5 ? 'Both warm and easy-going' : 'Similar directness');
  if (parts.E >= 0.8) reasons.push(Math.abs(a.E - b.E) >= 0.5 ? 'Talker + listener balance' : 'Matching social energy');
  if (parts.N >= 0.75) reasons.push('Calm combined vibe');
  if (parts.C >= 0.8) reasons.push('Similar planning style');
  if (!reasons.length) reasons.push('Different vibes — could be interesting');

  return { score, parts, reasons: reasons.slice(0, 3) };
}

module.exports = { compatibility, WEIGHTS };
