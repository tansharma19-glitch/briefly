import { pick } from './rank.js';

const $ = id => document.getElementById(id);
const COLOURS = { India: '#c2410c', World: '#1d4ed8', Business: '#0f766e', Technology: '#a21caf', AI: '#6d28d9', Science: '#0369a1', Culture: '#be185d', Sport: '#15803d' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('briefly.' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('briefly.' + k, JSON.stringify(v)); } catch { /* storage is off: the app still works for this visit */ } };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const STALE = 3 * 36e5;

let news, prefs, round, seen = new Map(load('seen', []));

function ago(t) {
  const m = Math.max(1, Math.round((Date.now() - t) / 6e4));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : 'yesterday';
}
function newRound() {
  round = { at: Date.now(), index: 0, items: pick(news.items, prefs, new Set(seen.keys())) };
  save('round', round);
  draw();
}
function markSeen(a) {
  for (const id of a.ids) seen.set(id, Date.now());
  seen = new Map([...seen].filter(([, t]) => Date.now() - t < 72 * 36e5));
  save('seen', [...seen]);
}
function card(a) {
  const pic = el('div', { className: 'pic' }, el('b', { textContent: a.topic }));
  if (a.image) {
    const img = el('img', { alt: '', decoding: 'async' });
    img.onerror = () => img.remove();
    img.src = a.image;
    pic.append(img);
  }
  const read = el('a', { className: 'read', href: a.url, target: '_blank', rel: 'noopener', textContent: `Read at ${a.source} ` });
  if (a.others.length) read.append(el('span', { textContent: `· also in ${a.others.join(', ')}` }));
  const c = el('article', {}, pic, el('div', { className: 'txt' },
    el('p', { className: 'meta' }, el('i', { textContent: a.topic }), ` · ${a.source} · ${ago(a.date)}`),
    el('h1', { textContent: a.title }), el('p', { className: 'sum', textContent: a.summary }), read));
  c.style.setProperty('--c', COLOURS[a.topic] ?? '#444');
  return c;
}
function endCard() {
  const n = round.items.length;
  const more = pick(news.items, prefs, new Set([...seen.keys(), ...round.items.flatMap(a => a.ids)])).length;
  const e = el('section', { className: 'end' },
    el('h1', { textContent: n ? 'That’s the news.' : 'Nothing new yet.' }),
    el('p', { textContent: n ? `You’ve seen your top ${n}. Come back later for a fresh round.` : 'You’re up to date with these topics and sources. Add more, or check back later.' }));
  if (more) e.append(el('button', { textContent: `Show ${more} more`, onclick: () => { round.items.forEach(markSeen); newRound(); } }));
  e.append(el('button', { className: 'ghost', textContent: 'Change topics', onclick: openSettings }));
  return e;
}
function draw() {
  $('deck').replaceChildren(...round.items.map(card), endCard());
  $('bars').replaceChildren(...round.items.map(() => el('i')));
  $('deck').scrollTop = round.index * $('deck').clientHeight;
  progress();
}
function progress() {
  if (!round) return;
  const i = Math.round($('deck').scrollTop / $('deck').clientHeight);
  [...$('bars').children].forEach((b, n) => b.classList.toggle('on', n <= i));
  if (round.items[i]) markSeen(round.items[i]);
  if (i !== round.index) { round.index = i; save('round', round); }
}
const go = d => $('deck').children[Math.round($('deck').scrollTop / $('deck').clientHeight) + d]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });

function chips(box, type, values, on) {
  $(box).replaceChildren(...values.map(v => el('label', {}, el('input', { type, name: box, value: v, id: `${box}-${v}`, checked: on(v) }), String(v))));
}
let before;
function openSettings() {
  if (!news) return;
  const first = !round;
  $('st').textContent = first ? 'What do you want to read?' : 'Your news';
  $('done').textContent = first ? 'Start' : 'Done';
  $('intro').hidden = !first;
  chips('topics', 'checkbox', news.topics, v => prefs.topics.includes(v));
  chips('sources', 'checkbox', news.sources, v => prefs.sources.includes(v));
  chips('counts', 'radio', [5, 6, 7, 8], v => prefs.count === v);
  $('follow').value = prefs.follow.join(', ');
  $('mute').value = prefs.mute.join(', ');
  $('updated').textContent = `News last refreshed ${ago(news.updated)}.`;
  before = JSON.stringify(prefs);
  $('settings').showModal();
}
$('settings').addEventListener('close', () => {
  const on = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  const terms = id => [...new Set($(id).value.split(',').map(s => s.trim()).filter(Boolean))];
  prefs = { topics: on('topics'), sources: on('sources'), count: +on('counts')[0] || 7, follow: terms('follow'), mute: terms('mute'),
    knownTopics: news.topics, knownSources: news.sources };
  save('prefs', prefs);
  if (!round || JSON.stringify(prefs) !== before) {
    // Stories not reached yet stay available for the new round.
    newRound();
  }
});
$('settings').addEventListener('click', e => { if (e.target === $('settings')) $('settings').close(); });
$('open').onclick = openSettings;
let wait;
$('deck').addEventListener('scroll', () => { clearTimeout(wait); wait = setTimeout(progress, 80); });
addEventListener('resize', () => { if (round) $('deck').scrollTop = round.index * $('deck').clientHeight; });
addEventListener('keydown', e => {
  if ($('settings').open) return;
  if (['ArrowDown', 'ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); go(1); }
  if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); }
});

async function start() {
  try {
    const r = await fetch('news.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    news = await r.json();
  } catch {
    if (news) return;
    $('deck').replaceChildren(el('section', { className: 'end' }, el('h1', { textContent: 'Can’t reach the news.' }), el('p', { textContent: 'Check your connection and try again.' }), el('button', { textContent: 'Try again', onclick: start })));
    return;
  }
  const p = load('prefs', null);
  // Topics and sources added to feeds.json later start switched on.
  const merge = (chosen, known, all) => p ? all.filter(v => chosen.includes(v) || !known.includes(v)) : all;
  prefs = { count: 7, follow: [], mute: [], ...p,
    topics: merge(p?.topics, p?.knownTopics, news.topics), sources: merge(p?.sources, p?.knownSources, news.sources),
    knownTopics: news.topics, knownSources: news.sources };
  round = load('round', null);
  if (!p) { round = null; if (!$('settings').open) openSettings(); return; }
  if (!round?.items?.length || Date.now() - round.at > STALE) newRound(); else draw();
}
// Reopening the app from the Home Screen does not reload it, so check for a stale round.
document.addEventListener('visibilitychange', () => { if (!document.hidden && round && !$('settings').open && Date.now() - round.at > STALE) start(); });
navigator.serviceWorker?.register('sw.js').catch(() => {});
start();
