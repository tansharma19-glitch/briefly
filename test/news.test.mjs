import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, shorten, ogImage } from '../scripts/parse.mjs';
import { pick, mentions, fit } from '../site/rank.js';
const now = Date.now(), d = new Date(now - 36e5).toUTCString();
const item = (id, title, o = {}) => ({ id, title, summary: '', url: 'https://x.test/' + id, image: 'i', source: 'A', topic: 'World', pos: 5, date: now - 36e5, ...o });
const prefs = { topics: ['World', 'Sport'], sources: ['A', 'B'], follow: [], mute: [], count: 5 };

test('parses RSS, unescapes text and takes the widest photo', () => {
  const [a, ...rest] = parseFeed(`<rss><channel><item><title><![CDATA[Tom &amp; Jerry&#8217;s day]]></title><link>https://x.test/a?b=1&amp;c=2</link><description>&lt;p&gt;Hello &lt;b&gt;there&lt;/b&gt;&lt;/p&gt;</description><pubDate>${d}</pubDate><media:content width="140" url="https://i.test/s.jpg"/><media:content width="700" url="https://i.test/l.jpg?a=1&amp;s=2"/></item><item><title>Bad</title><link>javascript:alert(1)</link><pubDate>${d}</pubDate></item></channel></rss>`, { source: 'A', topic: 'World' }, now);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.title, a.summary, a.url, a.image], ['Tom & Jerry’s day', 'Hello there', 'https://x.test/a?b=1&c=2', 'https://i.test/l.jpg?a=1&s=2']);
});
test('parses Atom and enlarges BBC photos', () => {
  const [a] = parseFeed(`<feed><entry><title>T</title><link rel="alternate" href="https://x.test/a"/><published>${new Date(now).toISOString()}</published><media:thumbnail url="https://ichef.bbci.co.uk/ace/standard/240/x.jpg"/></entry></feed>`, {}, now);
  assert.equal(a.image, 'https://ichef.bbci.co.uk/ace/standard/800/x.jpg');
});
test('shortens at a sentence, reads og:image', () => {
  assert.equal(shorten('One two three four five. Six seven eight nine', 7), 'One two three four five.');
  assert.equal(ogImage('<meta content="https://i.test/a.jpg" property="og:image">'), 'https://i.test/a.jpg');
});
test('groups the same story across sources and ranks it first', () => {
  const r = pick([item('1', 'Local council opens library'), item('2', 'Earthquake strikes northern Japan coast'), item('3', 'Powerful earthquake strikes Japan coast', { source: 'B' })], prefs, new Set(), now);
  assert.equal(r.length, 2); assert.equal(r[0].others.length, 1); assert.deepEqual(r[0].ids.sort(), ['2', '3']);
});
test('honours topics, sources, follow, mute, seen and count', () => {
  const all = [item('1', 'Alpha one'), item('2', 'Bravo two', { source: 'C' }), item('3', 'Chess final', { topic: 'Culture' }), item('4', 'Delta gossip'), item('5', 'Echo five')];
  assert.deepEqual(pick(all, { ...prefs, follow: ['chess'], mute: ['gossip'] }, new Set(['5']), now).map(a => a.id), ['3', '1']);
  assert.equal(pick(all, { ...prefs, count: 1 }, new Set(), now).length, 1);
  assert.equal(mentions(item('9', 'The chair said'), ['AI']), false);
});
test('typed topics match related wording but not single loose words', () => {
  const f = t => fit(item('1', t), ['enterprise agentic AI']);
  assert.equal(f('Enterprise AI agents arrive'), 1);
  assert.ok(f('Cognition brings its AI coding agent to iPhone') > 0.6);
  assert.equal(f('AI pop star tops the chart'), 0);
  assert.equal(f('Estate agent said prices fell'), 0);
  assert.equal(fit(item('2', 'The chair said'), ['AI']), 0);
});
