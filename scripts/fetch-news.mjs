import { readFile, writeFile } from 'node:fs/promises';
import { parseFeed, ogImage } from './parse.mjs';

const get = async url => {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-news-reader)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
};
const root = new URL('../', import.meta.url);
const feeds = JSON.parse(await readFile(new URL('feeds.json', root), 'utf8'));
let failed = 0;
const items = (await Promise.all(feeds.map(async f => {
  try {
    const found = parseFeed(await get(f.url), f);
    console.log(`${f.source} / ${f.topic}: ${found.length}`);
    return found;
  } catch (e) { failed++; console.error(`FAILED ${f.source} / ${f.topic}: ${e.message}`); return []; }
}))).flat();
// Failing here leaves the last good edition online.
if (!items.length) { console.error('No stories from any feed.'); process.exit(1); }

const queue = items.filter(a => !a.image && a.pos < 15);
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let a; (a = queue.shift());) try { a.image = ogImage(await get(a.url)); } catch { /* the card shows its topic colour */ }
}));
await writeFile(new URL('site/news.json', root), JSON.stringify({
  updated: Date.now(), topics: [...new Set(feeds.map(f => f.topic))], sources: [...new Set(feeds.map(f => f.source))], items
}));
console.log(`${items.length} stories, ${items.filter(a => a.image).length} with photos, ${failed} of ${feeds.length} feeds failed`);
