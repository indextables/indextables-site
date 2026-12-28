// @spec SITE-UI-SEARCH-001
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageMetadataProblems } from '../scripts/seo-check.mjs';

test('home metadata rejects duplicated names and an article type', () => {
  const html = '<title>IndexTables | IndexTables</title><meta property="og:type" content="article">';
  const problems = pageMetadataProblems(html, '/');
  assert.ok(problems.some((message) => message.includes('home title')));
  assert.ok(problems.some((message) => message.includes('og:type')));
});

// @spec SITE-CONT-SEO-ARCH-001
test('archive metadata requires a version label, its own canonical, and a visible notice', () => {
  const html = '<title>Quickstart | IndexTables</title><meta name="description" content="Quickstart">' +
    '<link rel="canonical" href="https://www.indextables.io/start/spark/">';
  const problems = pageMetadataProblems(html, '/0.5/docs/getting-started/quickstart/');
  for (const expected of ['0.5.x', 'canonical', 'legacy notice'])
    assert.ok(problems.some((message) => message.includes(expected)), expected);
});

// @spec SITE-UI-JSONLD-001
test('structured data rejects missing types, nonvisible claims and ratings', () => {
  const html = `<h1>Quickstart</h1>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
    {"@type":"TechArticle","headline":"New claims","aggregateRating":{"ratingValue":5}}
    ]}</script>`;
  assert.ok(pageMetadataProblems(html, '/start/spark/').some((message) => message.includes('JSON-LD')));
});

// @spec SITE-UI-HEADING-001, SITE-CONT-SEO-DESC-001, SITE-UI-SHARE-001
test('rendered checks reject two primary headings, a short description and missing share tags', () => {
  const html = '<title>Quickstart</title><meta name="description" content="Short"><h1>One</h1><h1>Two</h1>';
  const problems = pageMetadataProblems(html, '/start/spark/');
  for (const expected of ['one h1', 'description', 'og:image', 'twitter:image'])
    assert.ok(problems.some((message) => message.includes(expected)), expected);
});

// @spec SITE-CONT-SEO-DESC-001
test('rendered title and description must be unique across pages', () => {
  const html = '<title>Same title</title><meta name="description" ' +
    'content="A description with enough detail to meet the required length for metadata.">';
  const seen = { titles: new Map(), descriptions: new Map() };
  pageMetadataProblems(html, '/first/', seen);
  const problems = pageMetadataProblems(html, '/second/', seen);
  assert.ok(problems.includes('title duplicates /first/'));
  assert.ok(problems.includes('description duplicates /first/'));
});
