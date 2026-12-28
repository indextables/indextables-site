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
