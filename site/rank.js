// Chooses the top stories: how many publishers carry it, how high they place it, how new it is, and what you follow.
const STOP = new Set('about after again amid from have into more over says said than that their they this what when where which while will with would your were been being could first year years'.split(' '));
const words = s => new Set(s.toLowerCase().replace(/[’']s\b/g, '').match(/[\p{L}\p{N}]{3,}/gu)?.filter(w => !STOP.has(w) && !/^(the|and|for|are|but|not|has|its|his|her|how|who|why|new|was|can|out)$/.test(w)) ?? []);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const mentions = (a, terms) => terms.some(t => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(t)}($|[^\\p{L}\\p{N}])`, 'iu').test(`${a.title} ${a.summary}`));

// How well a story fits a typed topic, 0 to 1. Longer topics need most of their words, in any order: "enterprise agentic AI" fits a story on AI agents.
export function fit(a, terms) {
  const s = `${a.title} ${a.summary}`;
  return Math.max(0, ...terms.map(t => {
    const ws = [...words(t), ...(t.match(/\b[\p{L}\p{N}]{2}\b/gu)?.filter(w => w === w.toUpperCase()) ?? [])];
    if (!ws.length) return mentions(a, [t]) ? 1 : 0;
    const n = ws.filter(w => {
      const stem = w.length > 4 ? w.replace(/s$/, '').replace(/tic$/, 't') : w;
      return new RegExp(`(^|[^\\p{L}\\p{N}])${esc(stem)}(s|es|ic|ing)?($|[^\\p{L}\\p{N}])`, 'iu').test(s);
    }).length;
    return n >= Math.ceil(ws.length * 0.6) ? n / ws.length : 0;
  }));
}

function same(a, b) {
  if (a.lead.id === b.id) return true;
  let n = 0;
  for (const w of b.w) if (a.w.has(w)) n++;
  return n >= 3 && n / Math.min(a.w.size, b.w.size) >= 0.5;
}

// Other coverage of the same story, then stories sharing two distinctive headline words and three overall.
export function related(a, items, max = 3) {
  const full = b => words(`${b.title} ${b.summary}`);
  const all = new Map(items.map(b => [b, full(b)]));
  const rare = w => new Set([...w].filter(x => { let n = 0; for (const s of all.values()) if (s.has(x)) n++; return n <= 8; }));
  const head = rare(words(a.title)), body = rare(full(a));
  const out = new Map();
  for (const [b, w] of all) {
    if (b.id === a.id || out.has(b.id)) continue;
    const n = [...w].filter(x => body.has(x)).length, h = [...words(b.title)].filter(x => head.has(x)).length;
    if (a.ids?.includes(b.id) || (h >= 2 && n >= 3)) out.set(b.id, { b, n: n + (a.ids?.includes(b.id) ? 100 : 0) });
  }
  return [...out.values()].sort((x, y) => y.n - x.n).slice(0, max).map(x => x.b);
}

// Turns "More" (+1) and "Less" (-1) taps into a score: mostly shared headline words, then topic, then publisher.
export function taste(votes, items) {
  if (!votes.length) return () => 0;
  const seenIn = new Map(), word = new Map(), kind = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
  for (const a of items) for (const w of words(a.title)) add(seenIn, w, 1);
  const common = Math.max(3, items.length * 0.03);
  for (const x of votes) {
    for (const w of words(x.title)) if ((seenIn.get(w) ?? 0) <= common) add(word, w, x.v);
    for (const k of ['topic', 'source']) { add(kind, k + x[k], x.v); add(kind, k + x[k] + '#', 1); }
  }
  // One tap on a topic or publisher counts a little; a consistent pattern counts more.
  const lean = k => (kind.get(k) ?? 0) / ((kind.get(k + '#') ?? 0) + 3);
  const cap = (n, m) => Math.max(-m, Math.min(m, n));
  return a => cap([...words(a.title)].reduce((s, w) => s + 0.6 * cap(word.get(w) ?? 0, 3), 0), 2.5) + 2 * lean('topic' + a.topic) + lean('source' + a.source);
}

export function pick(items, prefs, seen = new Set(), now = Date.now()) {
  const groups = [], liking = taste(prefs.votes ?? [], items);
  for (const a of items) {
    if (!prefs.sources.includes(a.source) || mentions(a, prefs.mute)) continue;
    const followed = fit(a, prefs.follow);
    if (!prefs.topics.includes(a.topic) && !followed) continue;
    const b = { ...a, w: words(a.title), followed };
    b.score = 2 * Math.exp(-(now - a.date) / 432e5) + Math.max(0, 1 - a.pos / 15) + (followed ? 3 + 2 * followed : 0) + (a.image ? 0.5 : 0) + liking(a);
    const g = groups.find(g => same(g, b));
    if (!g) groups.push({ lead: b, w: b.w, all: [b] });
    else { g.all.push(b); if (b.score > g.lead.score) g.lead = b; }
  }
  const pool = groups.filter(g => !g.all.some(a => seen.has(a.id))).map(g => {
    const others = [...new Set(g.all.map(a => a.source))].filter(s => s !== g.lead.source);
    const { w, score, ...lead } = g.lead;
    return { ...lead, others, ids: [...new Set(g.all.map(a => a.id))], score: score + 1.5 * others.length };
  });
  const out = [];
  const count = (k, v) => out.filter(a => a[k] === v).length;
  while (out.length < prefs.count && pool.length) {
    const val = a => a.score - 0.8 * count('topic', a.topic) - 0.4 * count('source', a.source);
    const best = pool.reduce((x, y) => val(y) > val(x) ? y : x);
    out.push(best); pool.splice(pool.indexOf(best), 1);
  }
  return out;
}
