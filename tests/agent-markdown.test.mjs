import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { absolute, notice, toBody } from '../src/lib/agent-markdown.mjs';

const origin = 'https://example.test';
const body = (s) => toBody(s, { origin });

// @spec SITE-MD-PAGE-006
test('links to pages are absolute and lead to Markdown; files, fragments and other hosts are kept', () => {
  assert.equal(absolute('/', origin), 'https://example.test/index.md');
  assert.equal(body('See [a](/guides/x/#y), [b](/llms.txt), [c](https://other.test/z) and [d](#here).'),
    'See [a](https://example.test/guides/x.md#y), [b](https://example.test/llms.txt), [c](https://other.test/z) and [d](#here).');
  assert.equal(body('<a href="/start/spark/">Spark</a>'), '[Spark](https://example.test/start/spark.md)');
  assert.equal(body('```text\n[a](/x/)\n```'), '```text\n[a](/x/)\n```');
});

// @spec SITE-MD-PAGE-008
test('call-outs, cards and the talk embed leave readable text', () => {
  assert.equal(body(':::caution[Subject to change]\nText.\n:::'), '**Subject to change**\n\nText.');
  assert.equal(body('<a class="card" href="/start/spark/"><p class="k">Dev</p><h3>First search</h3><p>Write a table.</p></a>'),
    '[Dev: First search: Write a table.](https://example.test/start/spark.md)');
  assert.match(body('<Talk />'), /youtube\.com.*0\.5\.x/);
});

// @spec SITE-MD-PAGE-007
test('a page that is not available, or is legacy, says so in its body', () => {
  assert.match(notice({ status: 'planned' }, origin), /not available yet/);
  assert.match(notice({ status: 'changing' }, origin), /still changing/);
  assert.match(notice({ status: 'available', legacy: true }, origin), /0\.5\.x/);
  assert.equal(notice({ status: 'available' }, origin), '');
});

const dist = new URL('../dist/', import.meta.url);
// @spec SITE-MD-PAGE-005, SITE-MD-PAGE-006, SITE-MD-INDEX-002, SITE-MD-INDEX-004
test('built output: absolute addresses, version, facts before links, status on lines', { skip: !existsSync(dist) && 'run the build first' }, () => {
  const host = 'https://' + readFileSync(new URL('../CNAME', import.meta.url), 'utf8').trim();
  const page = readFileSync(new URL('start/spark.md', dist), 'utf8');
  assert.ok(page.includes(`\nurl: ${host}/start/spark/\n`));
  const version = readFileSync(new URL('../data/agent-facts.yaml', import.meta.url), 'utf8').match(/^version: *"?([^"\s]+)/m)[1];
  assert.ok(page.includes(`\napplies_to: IndexTables ${version}\n`));
  assert.ok(!/\]\(\//.test(page.replace(/```[\s\S]*?```/g, '')));
  const idx = readFileSync(new URL('llms.txt', dist), 'utf8');
  assert.ok(idx.indexOf('Facts to know') > 0 && idx.indexOf('Facts to know') < idx.indexOf(`](${host}`));
  assert.ok(idx.indexOf('## Start here') < idx.indexOf('## Reference') && idx.indexOf('## Reference') < idx.indexOf('## Blog'));
  assert.match(idx, /Profiling and traces\]\([^)]*\) \(still changing\)/);
});
