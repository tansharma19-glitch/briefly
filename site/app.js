import { pick, related } from './rank.js';
import { dayKey, streaks, monthCells } from './days.js';
import { merge } from './merge.js';
import * as cloud from './account.js';

const $ = id => document.getElementById(id);
const COLOURS = { India: '#c2410c', World: '#1d4ed8', Business: '#0f766e', Technology: '#a21caf', AI: '#6d28d9', Science: '#0369a1', Culture: '#be185d', Sport: '#15803d' };
const signedIn = await cloud.finishSignIn();
// Each account on this device has its own drawer; 'briefly.' alone is for use without an account.
const GUEST = 'briefly.', drawer = cloud.account ? `briefly.u.${cloud.account.uid}.` : GUEST;
const load = (k, d, from = drawer) => { try { return JSON.parse(localStorage.getItem(from + k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(drawer + k, JSON.stringify(v)); } catch { /* storage is off: the app still works for this visit */ } };
const save = (k, v) => { keep(k, v); if (k !== 'round') syncSoon(); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const today = () => new Date().toDateString();

let news, prefs, round, seen = new Map(load('seen', [])), votes = load('votes', []), day = load('day', null), log = load('log', {});
const choose = (skip, count = prefs.count) => pick(news.items, { ...prefs, votes: votes.filter(x => x.v), count }, skip);

function ago(t) {
  const m = Math.max(1, Math.round((Date.now() - t) / 6e4));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : 'yesterday';
}
const finished = () => round.index >= round.items.length;
// Breaking: new since you last caught up, and either carried by several publishers or leading its section.
const breaking = () => choose(new Set(seen.keys()), 40).filter(a => a.date > (day?.at ?? 0) - 18e5 && Date.now() - a.date < 4 * 36e5 && (a.others.length || a.pos === 0)).slice(0, 3);
function newRound(urgent) {
  round = { date: today(), index: 0, reached: 0, breaking: !!urgent, extra: !urgent && doneToday(), items: urgent ?? choose(new Set(seen.keys())) };
  save('round', round);
  draw();
}
const doneToday = () => !!log[dayKey(new Date())]?.done;
// One full round a day, on whichever device it was read; after that, only breaking stories.
function resume() {
  const current = round?.date === today();
  if (!doneToday()) { if (!current || !round.items.length) return newRound(); }
  else if (!current || finished() || !(round.breaking || round.extra)) {
    const b = breaking();
    if (b.length || !current || !finished()) return newRound(b);
  }
  draw(); rerank();
}
// Keeps every card already reached and chooses the ones ahead again, so nothing moves under your thumb.
function rerank() {
  const keep = round.items.slice(0, (round.reached ?? round.index) + 1);
  const was = round.items.slice(keep.length).map(a => a.id).join();
  const next = round.breaking ? round.items.slice(keep.length) : choose(new Set([...seen.keys(), ...keep.flatMap(a => a.ids)]), Math.max(0, prefs.count - keep.length));
  round.items = [...keep, ...next];
  save('round', round);
  const deck = $('deck');
  while (deck.children.length > keep.length && deck.children.length > round.index + 1) deck.lastChild.remove();
  if (round.index >= keep.length) deck.lastChild.replaceWith(endCard()); else deck.append(...next.map(card), endCard());
  $('bars').replaceChildren(...round.items.map(() => el('i')));
  progress();
  return was !== next.map(a => a.id).join();
}
function markSeen(a) {
  for (const id of a.ids) seen.set(id, Date.now());
  seen = new Map([...seen].filter(([, t]) => Date.now() - t < 72 * 36e5));
  save('seen', [...seen]);
}
function vote(a, v) {
  const old = votes.find(x => x.id === a.id);
  votes = votes.filter(x => x !== old);
  const on = old?.v !== v;
  // An undone vote stays as a 0, so other devices undo it too.
  votes.push({ id: a.id, v: on ? v : 0, title: a.title, topic: a.topic, source: a.source, at: Date.now() });
  votes = votes.slice(-300);
  save('votes', votes);
  rerank();
  say(!on ? 'Undone' : v > 0 ? 'More like this coming up' : 'Less like this from now on');
}
let hush;
function say(t) {
  $('toast').textContent = t; $('toast').className = 'show';
  clearTimeout(hush); hush = setTimeout(() => { $('toast').className = ''; }, 1800);
}
function voteButtons(a) {
  const box = el('div', { className: 'votes' });
  const paint = () => { const v = votes.find(x => x.id === a.id)?.v; [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', v === (i ? -1 : 1))); };
  for (const v of [1, -1]) {
    const b = el('button', { onclick: () => { vote(a, v); paint(); } });
    b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" ${v < 0 ? 'style="transform:rotate(180deg)"' : ''}><path d="M7 11v9H3v-9zM7 11l4-8c1.7 0 3 1.200 3 3v3h5a2 2 0 0 1 2 2.300l-1.200 7a2 2 0 0 1-2 1.700H7"/></svg>`;
    b.title = v > 0 ? 'More like this' : 'Less like this';
    b.setAttribute('aria-label', v > 0 ? 'More like this' : 'Less like this');
    box.append(b);
  }
  paint();
  return box;
}
const askUrl = a => 'https://claude.ai/new?q=' + encodeURIComponent(`Please read this news story and explain it in more detail: what happened, the background, and why it matters. I may ask follow-up questions.\n\n${a.title} (${a.source})\n${a.url}`);
function detail(a) {
  const more = related(a, news.items);
  const box = el('div', { className: 'extra', hidden: true });
  if (more.length) box.append(el('h2', { textContent: 'Related coverage' }), ...more.map(b => el('a', { href: b.url, target: '_blank', rel: 'noopener' }, el('b', { textContent: b.title }), el('span', { textContent: `${b.source} · ${ago(b.date)}` }), b.summary)));
  else if (!a.detail) box.append(el('p', { textContent: `${a.source} only shares this short summary. For the rest, read the full story or ask Claude to explain it.` }));
  const btn = el('button', { className: 'expand', textContent: 'More detail', onclick: () => {
    const open = box.hidden, c = btn.closest('article');
    box.hidden = !open;
    c.classList.toggle('open', open);
    if (a.detail) c.querySelector('.sum').textContent = open ? a.detail : a.summary;
    btn.textContent = open ? 'Show less' : 'More detail';
    btn.setAttribute('aria-expanded', open);
    if (!open) c.querySelector('.body').scrollTop = 0;
  } });
  btn.setAttribute('aria-expanded', false);
  return [btn, box];
}
// Tracks the day's full round: stories reached, time spent with the app in view, and whether it was finished.
let since = Date.now();
function track() {
  const spent = Math.min(60, (Date.now() - since) / 1000);
  since = Date.now();
  if (!round?.items.length || round.breaking) return;
  const k = dayKey(new Date(round.date)), d = log[k] ?? { read: 0, total: 0, secs: 0, done: false };
  if (d.done) return;
  log[k] = { total: round.items.length, read: Math.max(d.read, Math.min(round.reached + 1, round.items.length)), secs: d.secs + spent, done: finished() };
  save('log', log);
}
const took = s => s < 60 ? `${Math.max(1, Math.round(s))} sec` : `${Math.round(s / 60)} min`;
let shown;
function drawDays() {
  const now = new Date(), t = log[dayKey(now)], { current, best, total } = streaks(log, now);
  $('now').textContent = t?.done ? `Done for today, in ${took(t.secs)}.` : t ? `Today: ${t.read} of ${t.total} stories so far.` : 'You haven’t started today’s stories yet.';
  $('stats').replaceChildren(...[[current, 'day streak'], [best, 'best streak'], [total, 'days done']].map(([n, l]) => el('div', {}, el('dd', { textContent: n }), el('dt', { textContent: l }))));
  $('mname').textContent = shown.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('next').disabled = shown.getFullYear() === now.getFullYear() && shown.getMonth() === now.getMonth();
  $('cal').replaceChildren(...monthCells(shown).map(d => {
    if (!d) return el('span');
    const e = log[dayKey(d)], state = e?.done ? 'done' : e ? 'part' : '';
    const c = el('span', { className: `${state}${dayKey(d) === dayKey(now) ? ' today' : ''}`, textContent: d.getDate() });
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${e?.done ? `done in ${took(e.secs)}` : e ? `${e.read} of ${e.total} stories` : 'not done'}`);
    c.title = c.getAttribute('aria-label');
    return c;
  }));
}
const turn = n => { shown = new Date(shown.getFullYear(), shown.getMonth() + n, 1); drawDays(); };
$('days').onclick = () => { const n = new Date(); shown = new Date(n.getFullYear(), n.getMonth(), 1); drawDays(); $('tracker').showModal(); };
$('shut').onclick = () => $('tracker').close();
$('prev').onclick = () => turn(-1);
$('next').onclick = () => turn(1);
$('tracker').addEventListener('click', e => { if (e.target === $('tracker')) $('tracker').close(); });

function card(a) {
  const pic = el('div', { className: 'pic' }, el('b', { textContent: a.topic }));
  if (a.image) {
    const img = el('img', { alt: '', decoding: 'async' });
    img.onerror = () => img.remove();
    img.src = a.image;
    pic.append(img);
  }
  const read = el('a', { className: 'read', href: a.url, target: '_blank', rel: 'noopener', textContent: `Read at ${a.source}` });
  const ask = el('a', { className: 'ask', href: askUrl(a), target: '_blank', rel: 'noopener', textContent: 'Ask Claude' });
  const c = el('article', {}, pic, el('div', { className: 'txt' },
    el('p', { className: 'meta' }, el('i', { textContent: round.breaking ? `Breaking · ${a.topic}` : a.topic }), ` · ${[a.source, ...a.others].join(', ')} · ${ago(a.date)}`),
    el('div', { className: 'body' }, el('h1', { textContent: a.title }), el('p', { className: 'sum', textContent: a.summary }), ...detail(a)), el('div', { className: 'foot' }, read, ask, voteButtons(a))));
  c.style.setProperty('--c', COLOURS[a.topic] ?? '#444');
  return c;
}
function endCard() {
  const n = round.items.length;
  const more = choose(new Set([...seen.keys(), ...round.items.flatMap(a => a.ids)])).length;
  const urgent = finished() ? breaking() : [];
  const e = el('section', { className: 'end' },
    el('h1', { textContent: n || doneToday() ? 'You’re all caught up' : 'Nothing new yet' }),
    el('p', { textContent: !n && doneToday() ? 'You’ve finished today’s stories, and there’s no breaking news right now.' : !n ? 'You’re up to date with these topics and sources. Add more, or check back later.'
      : round.breaking ? 'That’s the breaking news since you last looked. Your next full round is tomorrow.'
      : `Those were your top ${n} for today. Open Briefly again today and you’ll only see breaking news.` }));
  const t = log[dayKey(new Date(round.date))];
  if (t?.done && (!n || !round.breaking)) {
    const s = streaks(log, new Date()).current;
    e.prepend(el('div', { className: 'star' }));
    e.append(el('p', { className: 'won', textContent: `Done in ${took(t.secs)}. ${s > 1 ? `That’s ${s} days in a row.` : 'That’s today’s star.'}` }));
  }
  if (urgent.length) e.append(el('button', { textContent: `See ${urgent.length} breaking`, onclick: () => newRound(urgent) }));
  if (more) e.append(el('button', { className: 'ghost', textContent: `Show ${more} more anyway`, onclick: () => { round.items.forEach(markSeen); newRound(); } }));
  e.append(el('button', { className: 'ghost', textContent: 'Change topics', onclick: openSettings }));
  return e;
}
function draw() {
  $('top').hidden = false;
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
  if (i !== round.index) {
    round.index = i; round.reached = Math.max(round.reached ?? 0, i); save('round', round);
    if (finished() && round.items.length) {
      day = { at: Date.now() }; save('day', day);
      track();
      $('deck').lastChild.replaceWith(endCard());
    }
  }
  track();
}
const go = d => $('deck').children[Math.round($('deck').scrollTop / $('deck').clientHeight) + d]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });

function chips(box, type, values, on) {
  $(box).replaceChildren(...values.map(v => el('label', {}, el('input', { type, name: box, value: v, id: `${box}-${v}`, checked: on(v) }), String(v))));
}
const learned = () => { const n = votes.filter(x => x.v).length; $('learned').hidden = !n; $('count').textContent = `Learning from ${n} ${n === 1 ? 'story' : 'stories'} you rated.`; };
$('forget').onclick = () => { votes = votes.map(x => ({ ...x, v: 0, at: Date.now() })); save('votes', votes); learned(); if (round) { draw(); rerank(); } };
let before;
function openSettings() {
  if (!news || !prefs) return;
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
  learned();
  const { at, ...plain } = prefs;
  before = JSON.stringify({ topics: plain.topics, sources: plain.sources, count: plain.count, follow: plain.follow, mute: plain.mute, knownTopics: plain.knownTopics, knownSources: plain.knownSources });
  drawAccount();
  $('settings').showModal();
}
$('settings').addEventListener('close', () => {
  const on = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  const terms = id => [...new Set($(id).value.split(',').map(s => s.trim()).filter(Boolean))];
  const next = { topics: on('topics'), sources: on('sources'), count: +on('counts')[0] || 7, follow: terms('follow'), mute: terms('mute'),
    knownTopics: news.topics, knownSources: news.sources };
  if (!round || JSON.stringify(next) !== before) {
    prefs = { ...next, at: Date.now() };
    save('prefs', prefs);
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
  if (document.querySelector('dialog[open]')) return;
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
    notice('Can’t reach the news', 'Check your connection and try again.', ['Try again', start]);
    return;
  }
  if (cloud.account && !round) {
    if (!load('synced', false)) notice('Getting your news', 'Loading your topics and stars.');
    if (!await firstSync()) return;
  }
  const p = readPrefs();
  round ??= load('round', null);
  if (!p) { round = null; if (cloud.enabled && !cloud.account && !welcomed) welcome(); else if (!$('settings').open) openSettings(); return; }
  resume();
}
function readPrefs() {
  const p = load('prefs', null);
  // Topics and sources added to feeds.json later start switched on.
  const merge = (chosen, known, all) => p ? all.filter(v => chosen.includes(v) || !known.includes(v)) : all;
  prefs = { count: 7, follow: [], mute: [], ...p,
    topics: merge(p?.topics, p?.knownTopics, news.topics), sources: merge(p?.sources, p?.knownSources, news.sources),
    knownTopics: news.topics, knownSources: news.sources };
  return p;
}

// Sync: read the account's record, combine it with this device's, and save the result back.
const mine = () => ({ prefs: load('prefs', null), seen: [...seen], votes, day, log });
function take(s) {
  seen = new Map(s.seen.filter(([, t]) => Date.now() - t < 72 * 36e5)); votes = s.votes; day = s.day; log = s.log;
  for (const [k, v] of Object.entries({ seen: [...seen], votes, day, log, ...(s.prefs && { prefs: s.prefs }) })) keep(k, v);
}
let later, syncing;
function syncSoon() { if (cloud.account) { clearTimeout(later); later = setTimeout(sync, 4000); } }
async function sync() {
  if (!cloud.account) return true;
  if (syncing) return syncing;
  clearTimeout(later);
  return syncing = (async () => {
    try {
      for (let n = 0; n < 4; n++) {
        const theirs = await cloud.pull();
        const all = merge(mine(), theirs?.state);
        take(all);
        if (theirs && JSON.stringify(theirs.state) === JSON.stringify(all)) return true;
        if (await cloud.push(all, theirs?.version)) return true;
      }
    } catch (e) { console.warn('Not synced yet:', e.message); } finally { syncing = null; }
    return false;
  })();
}
// The first sync on a device must finish before asking for topics, or a new choice could replace the saved one.
async function firstSync() {
  if (signedIn === 'ok' && !firstSync.asked) {
    firstSync.asked = true;
    const g = k => load(k, null, GUEST);
    if (g('prefs') && await ask()) {
      take(merge(mine(), { prefs: { ...g('prefs'), at: 0 }, seen: g('seen') ?? [], votes: g('votes') ?? [], day: g('day'), log: g('log') ?? {} }));
      if (g('round')) keep('round', g('round'));
      for (const k of ['prefs', 'seen', 'votes', 'day', 'log', 'round']) localStorage.removeItem(GUEST + k);
    }
  }
  const ok = await sync();
  if (ok) { keep('synced', true); return true; }
  if (load('synced', false)) return true;
  notice('Can’t reach your account', 'Check your connection and try again.', ['Try again', start], ['Sign out', () => { cloud.signOut(); location.reload(); }]);
  return false;
}
function notice(title, body, ...buttons) {
  $('top').hidden = true;
  $('deck').replaceChildren(el('section', { className: 'end' }, el('h1', { textContent: title }), el('p', { textContent: body }),
    ...buttons.map(([t, f], i) => el('button', { textContent: t, className: i ? 'ghost' : '', onclick: f }))));
}
let welcomed = false;
function welcome() {
  notice('The day’s news in a few swipes', 'Sign in to keep your topics, stars and streak on every device. Briefly only gets your name and email address, never your Gmail.',
    ['Continue with Google', cloud.signIn], ['Use without an account', () => { welcomed = true; openSettings(); }]);
}
const ask = () => new Promise(done => {
  $('adopt').returnValue = '';
  $('adopt').addEventListener('close', () => done($('adopt').returnValue === 'add'), { once: true });
  $('adopt').showModal();
});
function drawAccount() {
  $('account').hidden = !cloud.enabled;
  const a = cloud.account;
  $('who').textContent = !a ? 'Sign in to keep your topics, ratings and stars on every device.' : cloud.expired() ? `Your sign-in for ${a.email} has expired. New activity is saved on this device until you sign in again.` : `Signed in as ${a.email}`;
  $('google').hidden = !!a && !cloud.expired();
  $('out').hidden = $('erase').hidden = !a;
  $('erase').textContent = 'Delete my data';
}
$('google').onclick = cloud.signIn;
$('out').onclick = async () => {
  await syncing;
  if (!cloud.expired() && !await sync()) return void ($('who').textContent = 'Couldn’t save your latest activity. Check your connection, then sign out again.');
  cloud.signOut(); location.reload();
};
$('erase').onclick = async () => {
  if ($('erase').textContent === 'Delete my data') return void ($('erase').textContent = 'Tap again to delete for good');
  clearTimeout(later);
  try { await syncing; await cloud.erase(); cloud.signOut(); location.reload(); } catch { $('who').textContent = 'Couldn’t delete your data. Check your connection and try again.'; $('erase').textContent = 'Delete my data'; }
};
// Picks up each new edition while the app is open, and whenever it is reopened.
let busy;
async function refresh(reopened) {
  if (busy || document.hidden || !round || $('settings').open) return;
  busy = true;
  try {
    if (reopened && await sync() && !$('settings').open) { readPrefs(); if (doneToday() && !finished() && !round.breaking && !round.extra) resume(); }
    const r = await fetch('news.json', { cache: 'no-cache' });
    const fresh = r.ok && await r.json();
    if ($('settings').open || !fresh) return;
    const changed = fresh.updated > news.updated;
    if (changed && String(fresh.topics) + fresh.sources !== String(news.topics) + news.sources) return start();
    if (changed) news = fresh;
    if (reopened && (round.date !== today() || (finished() && breaking().length))) resume();
    else if (changed && rerank()) say('Fresh stories added');
  } catch { /* offline: keep what is on screen */ } finally { busy = false; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { track(); sync(); } else since = Date.now(); refresh(true); });
setInterval(refresh, 5 * 6e4);
navigator.serviceWorker?.register('sw.js').catch(() => {});
if (signedIn && signedIn !== 'ok') say(signedIn === 'cancelled' ? 'Sign-in cancelled' : 'Sign-in didn’t work. Please try again');
start();
