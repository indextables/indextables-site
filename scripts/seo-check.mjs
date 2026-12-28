import { statSync } from 'node:fs';
import sharp from 'sharp';
import { shareAlt, shareCard } from '../src/lib/share.mjs';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'parse5';

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

const attr = (node, name) => node.attrs.find((at) => at.name === name)?.value;
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name);
const textOf = (node) => node.value ?? (node.childNodes ?? []).map(textOf).join('');

export const validDescription = (value) => typeof value === 'string' &&
  [...value.trim()].length >= 70 && [...value.trim()].length <= 160;

// @spec SITE-UI-SHARE-001
export async function shareImageProblem(file) {
  try {
    const png = sharp(file);
    const { format, width, height } = await png.metadata();
    if (format === 'png' && width === 1200 && height === 630 && statSync(file).size < 300_000) {
      await png.stats();
      return;
    }
  } catch {
    // Missing or unreadable files receive the same regeneration instruction.
  }
  return 'share image must be a valid 1200 × 630 PNG under 300 kB; run npm run share-image';
}

export function pageMetadataProblems(html, path, seen = { titles: new Map(), descriptions: new Map() }) {
  const nodes = [...elements(parse(html))];
  const head = nodes.find((node) => node.tagName === 'head');
  const tags = (tag) => head.childNodes.filter((node) => node.tagName === tag);
  const meta = (key, name) => tags('meta').filter((node) => attr(node, key) === name).map((node) => attr(node, 'content'));
  const problems = [];
  const titles = tags('title').map(textOf);
  const [title] = titles;
  const descriptions = meta('name', 'description');
  const home = path === '/';

  // @spec SITE-CONT-SEO-DESC-001, SITE-UI-HEADING-001, SITE-UI-SEO-CHECK-001
  if (titles.length !== 1 || !title.trim()) problems.push('expected one nonempty title');
  if (descriptions.length !== 1 || !validDescription(descriptions[0]))
    problems.push('expected one description of 70 to 160 characters');
  for (const [kind, value, seenValues] of [
    ['title', title, seen.titles], ['description', descriptions[0], seen.descriptions],
  ]) {
    if (!value) continue;
    const key = value.trim().replace(/\s+/g, ' ').toLowerCase();
    if (seenValues.has(key)) problems.push(`${kind} duplicates ${seenValues.get(key)}`);
    else seenValues.set(key, path);
  }
  const headings = nodes.filter((node) => node.tagName === 'h1');
  if (headings.length !== 1 || (home && !hasClass(headings[0], 'hero-h')))
    problems.push('expected exactly one h1, using the hero headline on the home page');

  // @spec SITE-UI-SHARE-001
  const image = new URL(shareCard.path, 'https://www.indextables.io').href;
  for (const [key, name, expected] of [
    ['property', 'og:image', image],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', shareAlt],
    ['name', 'twitter:image', image],
  ]) {
    const values = meta(key, name);
    if (values.length !== 1 || values[0] !== expected) problems.push(`invalid or missing ${name}`);
  }

  // @spec SITE-UI-SEARCH-001
  if (home && (!title?.startsWith('IndexTables') || !/lakehouse/i.test(title) || [...title].length > 60))
    problems.push('home title must identify IndexTables and its purpose in at most 60 characters');
  const types = meta('property', 'og:type');
  if (types.length !== 1 || types[0] !== (home ? 'website' : 'article'))
    problems.push(`expected one og:type of ${home ? 'website' : 'article'}`);

  // @spec SITE-CONT-SEO-ARCH-001
  if (path.startsWith('/0.5/')) {
    const description = meta('name', 'description')[0];
    if (!title?.includes('0.5.x') || !description?.includes('0.5.x'))
      problems.push('archive title and description must identify 0.5.x');
    const canonical = tags('link').filter((node) => attr(node, 'rel') === 'canonical');
    if (canonical.length !== 1 || attr(canonical[0], 'href') !== `https://www.indextables.io${path}`)
      problems.push('archive canonical must use its own URL');
    const notice = nodes.find((node) => hasClass(node, 'legacy-note'));
    if (!notice || !textOf(notice).includes('current version') ||
        ![...elements(notice)].some((node) => attr(node, 'href') === '/guides/migrate/from-0-5/'))
      problems.push('archive legacy notice must link to the migration guide');
  }

  // @spec SITE-UI-JSONLD-001
  const schemas = tags('script').filter((node) => attr(node, 'type') === 'application/ld+json');
  const structuredData = expectedSchema(nodes, path);
  if (structuredData.length === 0) {
    if (schemas.length) problems.push('unexpected JSON-LD on this page');
  } else {
    let actual;
    try {
      if (schemas.length === 1) actual = JSON.parse(textOf(schemas[0]));
    } catch {
      // Invalid JSON fails the same check as a missing record.
    }
    if (!isDeepStrictEqual(actual, { '@context': 'https://schema.org', '@graph': structuredData }))
      problems.push('JSON-LD must describe the visible page using its required schema types');
  }

  return problems;
}

function expectedSchema(nodes, path) {
  if (path === '/blog/' || path === '/404.html') return [];
  const home = 'https://www.indextables.io/';
  const url = new URL(path, home).href;
  const content = (match) => textOf(nodes.find(match) ?? {}).trim();
  const name = content((node) => hasClass(node, 'site-title'));
  const headline = content((node) => node.tagName === 'h1');
  if (path === '/') return [
    { '@type': 'SoftwareApplication', name, url, description: content((node) => hasClass(node, 'hero-h')) },
    { '@type': 'WebSite', name, url },
  ];
  if (path.startsWith('/blog/')) {
    const [datePublished, byline] = content((node) => hasClass(node, 'post-meta')).split(' · ');
    return [{
      '@type': 'BlogPosting', headline, url, datePublished,
      ...(byline && { author: byline.split(', ').map((name) => ({ '@type': 'Person', name })) }),
    }];
  }
  return [
    { '@type': 'TechArticle', headline, url },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name, item: home },
        { '@type': 'ListItem', position: 2, name: headline, item: url },
      ],
    },
  ];
}
