import { isDeepStrictEqual } from 'node:util';
import { parse } from 'parse5';

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

const attr = (node, name) => node.attrs.find((at) => at.name === name)?.value;
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name);
const textOf = (node) => node.value ?? (node.childNodes ?? []).map(textOf).join('');

export function pageMetadataProblems(html, path) {
  const nodes = [...elements(parse(html))];
  const head = nodes.find((node) => node.tagName === 'head');
  const tags = (tag) => head.childNodes.filter((node) => node.tagName === tag);
  const meta = (key, name) => tags('meta').filter((node) => attr(node, key) === name).map((node) => attr(node, 'content'));
  const problems = [];
  const [title] = tags('title').map(textOf);
  const home = path === '/';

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
