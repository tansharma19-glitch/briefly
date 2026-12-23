import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, parseTagValue: false });
const list = v => v == null ? [] : Array.isArray(v) ? v : [v];
const raw = v => String(typeof v === 'object' && v ? v['#text'] ?? '' : v ?? '');
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', pound: '£', euro: '€' };

export const decode = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return NAMED[e] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
// Feeds often escape their HTML once more, so decode, strip tags, decode again.
export const text = v => decode(decode(raw(v)).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();

export function shorten(s, max = 60) {
  s = s.replace(/\s*(Continue reading\.*…?|\[…\]|© 20\d\d TechCrunch.*)$/i, '').trim();
  const words = s.split(' ');
  if (words.length <= max) return s;
  const cut = words.slice(0, max).join(' ');
  const end = cut.search(/[.!?][”"’']?(?=\s[^.!?]*$)/);
  return end > cut.length * 0.4 ? cut.slice(0, end + 1) : cut.replace(/[,;:–—-]?$/, '…');
}

export const safeUrl = u => { try { const x = new URL(decode(raw(u)).trim()); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

function image(item) {
  const media = [...list(item['media:content']), ...list(item['media:group']).flatMap(g => list(g['media:content'])), ...list(item['media:thumbnail']),
    ...list(item.enclosure).filter(e => /^image/.test(e['@type'] ?? ''))]
    .filter(m => m?.['@url'] && !/^(video|audio)/.test(m['@type'] ?? m['@medium'] ?? ''))
    .sort((a, b) => (+b['@width'] || 0) - (+a['@width'] || 0));
  const url = media[0]?.['@url'] ?? decode(raw(item['content:encoded'] ?? item.description)).match(/<img[^>]+src=["']([^"']+)/i)?.[1];
  // The BBC lists a 240px thumbnail; the same address serves larger sizes.
  return safeUrl(url).replace(/(ichef\.bbci\.co\.uk\/.*?)\/240\//, '$1/800/');
}

export function parseFeed(xml, { source, topic }, now = Date.now()) {
  const doc = parser.parse(xml);
  const items = list(doc.rss?.channel?.item ?? doc.feed?.entry);
  return items.slice(0, 25).map((it, pos) => {
    const link = typeof it.link === 'string' ? it.link : (list(it.link).find(l => !l['@rel'] || l['@rel'] === 'alternate')?.['@href'] ?? raw(it.link));
    const url = safeUrl(link);
    const date = Date.parse(raw(it.pubDate ?? it.published ?? it.updated ?? it['dc:date']));
    const full = text(it.description ?? it.summary ?? it.content), summary = shorten(full), detail = shorten(full, 160);
    return {
      id: createHash('sha1').update(url.split(/[?#]/)[0]).digest('hex').slice(0, 12),
      title: text(it.title), summary, ...(detail.length > summary.length + 40 && { detail }),
      url, image: image(it), source, topic, pos, date: Math.min(date, now)
    };
  }).filter(a => a.title && a.url && now - a.date < 48 * 36e5);
}

export function ogImage(html) {
  const tag = html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i)?.[0];
  return safeUrl(tag?.match(/content=["']([^"']+)/i)?.[1]);
}
