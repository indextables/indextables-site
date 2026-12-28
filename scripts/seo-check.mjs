import { parse } from 'parse5';

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

const attr = (node, name) => node.attrs.find((at) => at.name === name)?.value;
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

  return problems;
}
