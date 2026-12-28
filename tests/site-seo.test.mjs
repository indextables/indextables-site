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
