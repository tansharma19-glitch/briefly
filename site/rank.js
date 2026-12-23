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

export function pick(items, prefs, seen = new Set(), now = Date.now()) {
  const groups = [];
  for (const a of items) {
    if (!prefs.sources.includes(a.source) || mentions(a, prefs.mute)) continue;
    const followed = fit(a, prefs.follow);
    if (!prefs.topics.includes(a.topic) && !followed) continue;
    const b = { ...a, w: words(a.title), followed };
    b.score = 2 * Math.exp(-(now - a.date) / 432e5) + Math.max(0, 1 - a.pos / 15) + (followed ? 3 + 2 * followed : 0) + (a.image ? 0.5 : 0);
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
