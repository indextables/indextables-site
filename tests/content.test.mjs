import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import YAML from 'yaml';
import { footnoteProblems, namesListedSettings, pages } from '../scripts/lib.mjs';

const page = (p) => readFileSync(new URL(`../src/content/docs/${p}`, import.meta.url), 'utf8');

// @spec SITE-CONT-SRC-001
test('a footnote needs a definition, a use, a link and the date it was read', () => {
  const good = 'One.[^a] Two.[^a]\n\n[^a]: [Page](https://example.org/), read 2026-12-22.\n';
  assert.deepEqual(footnoteProblems(good), []);
  assert.match(footnoteProblems('One.[^b]\n')[0], /b.*no definition/);
  assert.match(footnoteProblems('One.\n\n[^a]: [Page](https://example.org/), read 2026-12-22.\n')[0], /a.*not used/);
  assert.match(footnoteProblems('One.[^a]\n\n[^a]: Page, read 2026-12-22.\n')[0], /a.*link/);
  assert.match(footnoteProblems('One.[^a]\n\n[^a]: [Page](https://example.org/).\n')[0], /a.*date/);
  assert.deepEqual(footnoteProblems('```regex\n[^x]\n```\nand `[^y]`\n'), []);
});

// @spec SITE-CONT-CMP-001
test('the comparison answers the same questions for each kind of system', () => {
  const sections = page('why/compare.md').split(/^## /m);
  for (const name of ['Search servers', 'Delta Lake and Iceberg', 'Warehouse search indexes', 'Plain Parquet with Spark']) {
    const s = sections.find((x) => x.startsWith(name));
    assert.ok(s, name);
    for (const label of ['How it finds rows', 'Where the data lives', 'What runs all the time', 'When new rows are found', 'Better than IndexTables at', 'Choose it when'])
      assert.ok(s.includes(`**${label}`), `${name}: ${label}`);
  }
  assert.ok(sections.some((x) => x.startsWith('When IndexTables is the wrong choice')));
});

// @spec SITE-CONT-STAT-001
test('the pages where a newcomer decides link to the project status', () => {
  for (const p of ['index.mdx', 'why/why-indextables.md', 'why/compare.md', 'start/install.md', 'start/tasks.md', 'reference/availability.mdx'])
    assert.ok(page(p).includes('/why/project-status/'), p);
});

// @spec SITE-CONT-LIM-001
test('the known limits are linked from where a reader starts', () => {
  for (const p of ['index.mdx', 'start/install.md', 'start/tasks.md', 'reference/availability.mdx'])
    assert.ok(page(p).includes('/reference/known-limits/'), p);
  assert.match(page('reference/known-limits.md'), /^## .*without an error/m);
});

// @spec SITE-CONT-REL-001
test('pages name one release of the current product', () => {
  const { version } = YAML.parse(readFileSync(new URL('../data/agent-facts.yaml', import.meta.url), 'utf8'));
  for (const p of pages().filter((x) => !x.data.legacy))
    for (const [v] of p.text.matchAll(/\b0\.\d+\.\d+(?:-(?:alpha|beta|rc|SNAPSHOT)(?:\.?\d+)?|(?:a|b|rc)\d+)\b/g))
      assert.equal(v, v.includes('-') ? version : version.replace('-alpha.', 'a').replace('-beta.', 'b').replace('-rc.', 'rc'), p.rel);
});

// @spec SITE-CONT-KEY-001
test('settings are checked on every page but generated, legacy and planned ones', () => {
  assert.equal(namesListedSettings({ lid: { class: 'derived' } }), true);
  assert.equal(namesListedSettings({ lid: { class: 'derived' }, status: 'changing' }), true);
  assert.equal(namesListedSettings({ lid: { class: 'derived' }, status: 'planned' }), false);
  assert.equal(namesListedSettings({ lid: { class: 'authored' }, legacy: true }), false);
  assert.equal(namesListedSettings({ lid: { class: 'generated' } }), false);
});
