// The text transformation behind the Markdown output, free of Astro so that it can be tested alone.
// @spec SITE-MD-PAGE-003, SITE-MD-PAGE-004, SITE-MD-PAGE-006, SITE-MD-PAGE-008
const TALK = '[Watch the talk](https://www.youtube.com/watch?v=PqLCqE4zOY0). It describes IndexTables 0.5.x.';

/** The absolute address of a path of this site; a page's path gives the address of its Markdown. */
export function absolute(path, origin) {
  const [, p, hash = ''] = path.match(/^([^#]*)(#.*)?$/);
  if (/\.[a-z0-9]+$/i.test(p)) return origin + p + hash;
  const id = p.replace(/^\/|\/$/g, '');
  return `${origin}/${id === '' ? 'index' : id}.md${hash}`;
}

export function toBody(src, { origin, statusOf = () => 'unknown' }) {
  const prose = (line) => line
    .replace(/<TabItem[^>]*label="([^"]*)"[^>]*>/g, '**$1**\n')
    .replace(/<Spec id="([^"]*)"\s*\/>/g, (_, id) => `[spec ${id}: ${statusOf(id)}]`)
    .replace(/<Talk\s*\/>/g, TALK)
    .replace(/^(\s*):::(\w+)\[([^\]]*)\]\s*$/, '$1**$3**\n')
    .replace(/^(\s*):::(\w+)\s*$/, (_, s, kind) => `${s}**${kind[0].toUpperCase()}${kind.slice(1)}**\n`)
    .replace(/^\s*:::\s*$/, '')
    .replace(/<mark>(.*?)<\/mark>/g, '$1')
    .replace(/<\/(p|h[1-6])>\s*<(p|h[1-6])\b[^>]*>/g, ': ')
    .replace(/<\/a>\s*<a /g, '</a> · <a ')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g, (_, href, text) => `[${text.replace(/<[^>]*>/g, '')}](${href})`)
    .replace(/<\/?(Tabs|TabItem|Steps|Card|CardGrid|LinkCard|Aside|div|span|b|section|p|h[1-6]|iframe|button|Talk|Hero|Fragment)\b[^>]*>/g, '')
    .replace(/\{\/\*.*?\*\/\}/g, '')
    .replace(/\]\((\/[^)\s]*)\)/g, (_, path) => `](${absolute(path, origin)})`);
  let out = '', fence = false;
  for (const line of src.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; out += line + '\n'; continue; }
    if (fence) { out += line + '\n'; continue; }
    if (/^import .* from ['"].*['"];?\s*$/.test(line)) continue;
    out += prose(line).replace(/[ \t]+$/, '') + '\n';
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** The sentence that replaces the HTML page's notice; empty for an ordinary page. */
// @spec SITE-MD-PAGE-007
export function notice(d, origin) {
  if (d.legacy) return `> This page was written for IndexTables 0.5.x and does not describe the current version. See [Migrate from 0.5.x](${absolute('/guides/migrate/from-0-5/', origin)}).`;
  return {
    changing: '> This area is still changing. The page states only what is settled.',
    planned: '> This feature is planned. It is not available yet.',
    deferred: '> This feature is deferred. It is not available, and no work on it is scheduled.',
  }[d.status] ?? '';
}
