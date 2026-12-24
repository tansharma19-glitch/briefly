// Combines what two devices saved for the same person, so neither one's history is lost.
const newest = (a, b) => !a ? b : !b ? a : (b.at ?? 0) > (a.at ?? 0) ? b : a;

export function merge(a, b) {
  if (!b) b = {};
  const seen = new Map(a.seen);
  for (const [id, t] of b.seen ?? []) seen.set(id, Math.max(t, seen.get(id) ?? 0));
  const votes = new Map((a.votes ?? []).map(v => [v.id, v]));
  for (const v of b.votes ?? []) votes.set(v.id, newest(votes.get(v.id), v));
  const log = { ...a.log };
  for (const [k, d] of Object.entries(b.log ?? {})) {
    const c = log[k];
    if (!c || (d.done && !c.done) || (d.done === c.done && d.read > c.read)) log[k] = d;
  }
  return {
    prefs: newest(a.prefs, b.prefs) ?? null,
    seen: [...seen].sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1)),
    votes: [...votes.values()].sort((x, y) => (x.at ?? 0) - (y.at ?? 0) || (x.id < y.id ? -1 : 1)).slice(-300),
    day: newest(a.day, b.day) ?? null,
    log: Object.fromEntries(Object.entries(log).sort(([x], [y]) => x < y ? -1 : 1))
  };
}
