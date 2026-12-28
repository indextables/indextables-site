import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PREFIX = 'spark.indextables.';
const entry = (name, kind = 'key', section = 'Read', overrides = {}) => ({
  name: kind === 'streamReadOption' ? name : PREFIX + name,
  kind,
  section,
  aliases: [],
  type: 'string',
  values: [],
  min: null,
  max: null,
  minExclusive: false,
  default: null,
  defaultDescription: 'unset',
  scope: 'session',
  processKind: null,
  processSource: null,
  specs: ['SPARK-CFG-KEY'],
  ...overrides,
});

function registryFixture() {
  const keys = [
    entry('cache.disk.enabled', 'key', 'Caches', {
      type: 'bool',
      defaultDescription: 'unset (automatic when a writable local disk is available)',
      scope: 'process',
      processKind: 'fails',
      processSource: 'firstOperation',
    }),
    entry('observability.enabled', 'key', 'Observability', {
      type: 'bool',
      default: 'false',
      defaultDescription: 'false',
      scope: 'process',
      processKind: 'warns',
      processSource: 'sparkConf',
    }),
    entry('catalog.allowedClasses', 'key', 'Catalog', {
      type: 'list',
      defaultDescription: 'unset (the built-in supported session catalogs only)',
      scope: 'catalog',
    }),
    entry('catalog.cache.ttl.minutes', 'key', 'Catalog', { scope: 'lookupCatalog' }),
    entry('cache.custom.', 'family', 'Caches', { type: 'enum', values: ['on', 'off'] }),
    entry('legacy.setting', 'noOp', 'No-op keys'),
    entry('maxFilesPerTrigger', 'streamReadOption', 'Streaming read', {
      type: 'int',
      default: '1000',
      defaultDescription: '1,000 files per micro-batch',
    }),
  ];
  keys[0].aliases = [PREFIX + 'cache.legacyPath'];
  keys.push(...Array.from({ length: 96 }, (_, index) => entry(`fixture.${index}`, 'key', 'Filler')));
  return { format: 1, prefix: PREFIX, keys };
}

async function loadRegistryReader() {
  const text = readFileSync(new URL('../scripts/generate.mjs', import.meta.url), 'utf8');
  const start = text.indexOf('export function readRegistry');
  assert.notEqual(start, -1, 'readRegistry export is missing');
  const end = text.indexOf('\nconst CONFIG_TYPES', start);
  assert.ok(end > start, 'readRegistry helper boundary is missing');
  const source = text.slice(start, end);
  return (await import('data:text/javascript,' + encodeURIComponent(source))).readRegistry;
}

// @spec SITE-GEN-CFG-001, SITE-GEN-CFG-003, SITE-GEN-CFG-004
test('configuration export preserves scope notes, groups, aliases and separate entry kinds', async () => {
  const readRegistry = await loadRegistryReader();
  const registry = readRegistry(registryFixture());
  const byName = Object.fromEntries(registry.sections.flatMap(({ keys }) => keys).map((key) => [key.name, key]));

  assert.match(byName['cache.disk.enabled'].scopeNote, /Process-scoped.*later differing value fails.*first operation that creates the object/);
  assert.match(byName['observability.enabled'].scopeNote, /Process-scoped.*ignored with a warning.*SparkConf at library load/);
  assert.match(byName['catalog.allowedClasses'].scopeNote, /Catalog-scoped.*each statement.*operation options and table properties are not sources/);
  // @spec SITE-GEN-CFG-011
  assert.match(byName['catalog.cache.ttl.minutes'].scopeNote, /option of one companion lookup catalog.*not a `spark\.indextables\.` key/);
  assert.equal(byName['cache.custom.*'].kind, 'family');
  assert.deepEqual(byName['cache.disk.enabled'].aliases, ['cache.legacyPath']);
  assert.match(byName['cache.disk.enabled'].defaultDescription, /automatic/);
  assert.deepEqual(registry.noops, ['legacy.setting']);
  assert.deepEqual(registry.streamOptions.map(({ name }) => name), ['maxFilesPerTrigger']);
});

// @spec SITE-GEN-CFG-005
test('process-scoped notes cover every process kind and reject an unknown one', async () => {
  const readRegistry = await loadRegistryReader();
  const withKind = (processKind) => {
    const fixture = registryFixture();
    fixture.keys.push(entry('native.allocator.backgroundThreads', 'key', 'Native', { scope: 'process', processKind, processSource: 'sparkConf' }));
    return fixture;
  };
  const key = readRegistry(withKind('ignores')).sections.flatMap(({ keys }) => keys).find(({ name }) => name === 'native.allocator.backgroundThreads');
  assert.match(key.scopeNote, /Process-scoped.*ignored without a check.*SparkConf at library load/);
  assert.throws(() => readRegistry(withKind('other')), /export.*shape changed/i);
});

// @spec SITE-GEN-CFG-002
test('configuration export rejects unsupported formats and too few keys', async () => {
  const readRegistry = await loadRegistryReader();
  const fixture = registryFixture();
  assert.throws(() => readRegistry({ ...fixture, format: 2 }), /export.*shape changed/i);
  assert.throws(() => readRegistry({ ...fixture, keys: fixture.keys.slice(0, 6) }), /export.*shape changed/i);
});

// @spec SITE-GEN-RUN-002, SITE-CONT-CLASS-002
test('committed generated pages carry the generator comment and the pinned commit', () => {
  const lock = readFileSync(new URL('../upstream/lock.yaml', import.meta.url), 'utf8').match(/commit: (\w+)/)[1];
  for (const p of ['configuration', 'availability', 'specifications']) {
    const t = readFileSync(new URL(`../src/content/docs/reference/${p}.mdx`, import.meta.url), 'utf8');
    assert.match(t, /class: generated/);
    assert.ok(t.includes(`@${lock.slice(0, 7)}. Do not edit.`), p);
  }
});

// @spec SITE-GEN-AVAIL-002, SITE-GEN-AVAIL-004, SITE-GEN-AVAIL-005
test('a row naming slices is Available only when all are completed, Partial when one is started', async () => {
  const { readRoadmap, rowStatus } = await import('../scripts/lib.mjs');
  const roadmap = readRoadmap('# Roadmap\n\nCompleted slices: 0, 1, 54\n\nStarted slices: 55, 61\n');
  assert.deepEqual([...roadmap.completed], [0, 1, 54]);
  const some = { implemented: 3, gap: 5, deferred: 0 }, none = { implemented: 0, gap: 5, deferred: 0 };
  assert.equal(rowStatus({}, some, roadmap), 'implemented');
  assert.equal(rowStatus({ slices: [1, 54] }, some, roadmap), 'implemented');
  assert.equal(rowStatus({ slices: [55, 56] }, some, roadmap), 'partial');
  assert.equal(rowStatus({ slices: [54, 56] }, some, roadmap), 'partial');
  assert.equal(rowStatus({ slices: [56] }, some, roadmap), 'gap');
  assert.equal(rowStatus({ slices: [55] }, none, roadmap), 'gap');
  assert.equal(rowStatus({ slices: [55], force: 'planned' }, some, roadmap), 'planned');
  assert.throws(() => readRoadmap('Completed slices: 1\n'), /Started slices/);
  const loose = readRoadmap('Completed slices: 1, 2,.\nStarted slices:\n');
  assert.deepEqual([...loose.completed], [1, 2]);
  assert.equal(loose.started.size, 0);
  assert.throws(() => readRoadmap('Completed slices: 1, two\nStarted slices: 3\n'), /not a slice number: two/);
});

// @spec SITE-GEN-AVAIL-006
test('limits are the written note, never a count of requirements, and a Partial row needs one', async () => {
  const { rowLimits } = await import('../scripts/lib.mjs');
  assert.equal(rowLimits({ feature: 'A', note: 'Reads only' }, 'implemented'), 'Reads only');
  assert.equal(rowLimits({ feature: 'A' }, 'implemented'), '');
  assert.throws(() => rowLimits({ feature: 'Dual writes' }, 'partial'), /Dual writes/);
  const page = readFileSync(new URL('../src/content/docs/reference/availability.mdx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /requirements open/);
  // @spec SITE-GEN-AVAIL-001
  assert.match(page, /What works in IndexTables \d+\.\d+\.\d+/);
  assert.ok(page.includes('/reference/known-limits/'));
});

// @spec SITE-GEN-CFG-009
test('configuration tables lead with key and default, and code spans hold plain text', () => {
  const page = readFileSync(new URL('../src/content/docs/reference/configuration.mdx', import.meta.url), 'utf8');
  const heads = page.match(/^\| (?:Key|Option) \|.*$/gm);
  assert.ok(heads.length > 5);
  for (const h of heads) assert.match(h, /^\| (Key|Option) \| Default \| What it does \|$/);
  assert.doesNotMatch(page, /`[^`\n]*&(lt|#123);[^`\n]*`/);
});

// @spec SITE-UI-TABLE-001
test('code in the first column of a table can break', () => {
  const css = readFileSync(new URL('../src/styles/theme.css', import.meta.url), 'utf8');
  assert.match(css, /td:first-child code[^}]*overflow-wrap: anywhere/);
});

// @spec SITE-GEN-SPEC-003
test('the specification browser says what an open requirement means', () => {
  const page = readFileSync(new URL('../src/content/docs/reference/specifications.mdx', import.meta.url), 'utf8');
  assert.match(page, /open requirement does not by itself mean that a feature is missing[^\n]*\/reference\/availability\//);
});

// @spec SITE-GEN-CFG-006
test('configuration citations cover every entry kind and preserve group prefixes', async () => {
  const readRegistry = await loadRegistryReader();
  const fixture = registryFixture();
  fixture.keys[0].specs = ['SPARK-CFG-CORE-610', 'SPARK-CFG-CORE-611'];
  fixture.keys[4].specs = ['SPARK-CFG-FLD'];
  fixture.keys[5].specs = ['SPARK-CFG-SRC-016'];
  fixture.keys[6].specs = ['SPARK-STR-OPT-001'];
  assert.deepEqual(readRegistry(fixture).cites, [
    'SPARK-CFG-CORE', 'SPARK-CFG-FLD', 'SPARK-CFG-KEY', 'SPARK-CFG-REG', 'SPARK-CFG-SRC', 'SPARK-STR-OPT',
  ]);
});

// @spec SITE-GEN-CFG-006
test('the configuration page cites the contracts for the registry and cache settings', async () => {
  const { splitFrontmatter } = await import('../scripts/lib.mjs');
  const text = readFileSync(new URL('../src/content/docs/reference/configuration.mdx', import.meta.url), 'utf8');
  const { data } = splitFrontmatter(text);
  for (const group of ['SPARK-CFG-REG', 'SPARK-CFG-CORE', 'SPARK-RD-PRE']) {
    assert.ok(data.lid.cites.includes(group), group);
  }
});

// @spec SITE-GEN-SPEC-001, SITE-GEN-SPEC-002
test('specification browser links every snapshot file once at the pin with its marker counts', async () => {
  const { readSnapshot, readLock } = await import('../scripts/lib.mjs');
  const { repo, commit } = readLock();
  const files = new Map();
  for (const [id, { f, m }] of Object.entries(readSnapshot().specs)) {
    if (!files.has(f)) files.set(f, { implemented: 0, gap: 0, deferred: 0, groups: new Set() });
    files.get(f)[m]++;
    files.get(f).groups.add(id.replace(/-\d+$/, ''));
  }
  const browser = readFileSync(new URL('../src/content/docs/reference/specifications.mdx', import.meta.url), 'utf8');
  const rows = browser.split('\n').filter(line => line.startsWith('| ['));
  assert.equal(rows.length, files.size);
  for (const [file, n] of files) {
    const link = `https://github.com/${repo}/blob/${commit}/${file}`;
    const row = rows.find(line => line.includes(`](${link}) |`));
    assert.ok(row, file);
    assert.ok(row.includes(`| ${n.implemented} | ${n.gap} | ${n.deferred} |`), file);
    assert.deepEqual(new Set([...row.matchAll(/`([A-Z0-9-]+)`/g)].map(match => match[1])), n.groups, file);
  }
});

// @spec SITE-GEN-CFG-007, SITE-GEN-CFG-008
test('every key has a sentence, no sentence names a missing key, and the reference shows them', async () => {
  const text = readFileSync(new URL('../scripts/generate.mjs', import.meta.url), 'utf8');
  const source = text.slice(text.indexOf('export function describeKeys'), text.indexOf('const CONFIG_TYPES'));
  const { describeKeys } = await import('data:text/javascript,' + encodeURIComponent(source));
  const registry = { sections: [{ keys: [{ name: 'a.b' }, { name: 'f.*' }] }], streamOptions: [{ name: 's' }] };
  assert.equal(describeKeys(registry, { 'a.b': 'B.', 'f.': 'F.', s: 'S.' })({ name: 'f.*' }), 'F.');
  assert.throws(() => describeKeys(registry, { 'a.b': 'B.', s: 'S.', old: 'O.' }), /no sentence for f\.; no such key: old/);
  const page = readFileSync(new URL('../src/content/docs/reference/configuration.mdx', import.meta.url), 'utf8');
  assert.match(page, /\| `read\.batchQueueDepth` \| `?\w+`? \| Result batches a scan prepares ahead of Spark\. /);
});

// @spec SITE-CONT-KEY-001
test('a setting a page names must be in the configuration reference', async () => {
  const { referenceSettings, unknownSettings } = await import('../scripts/lib.mjs');
  const ref = referenceSettings([
    '| `read.mode` | `fast` | How. Type: enum (`fast`, `exact`). Also `read.oldMode`. |', '| `indexing.typemap.*` | unset | Per column. |',
    '| `storage.*` | unset | Any. |', '| `schema.policy` | unset | Policy. |', '| `storage.retry.maxRetries` | `3` | Tries. |', '- `cache.old.ttl.ms`', '- `cache.new.ttl.ms`',
  ].join('\n'));
  const bad = (text) => unknownSettings(text, ref);
  assert.deepEqual(bad('`read.mode`, `read.oldMode`, `indexing.typemap.message`, `cache.*.ttl.ms`, `storage.retry.*`, `logs.events`, `read.mode=exact`'), []);
  assert.deepEqual(bad('```python\nspark.conf.set("spark.indextables.read.mood", "exact")\n```'), ['read.mood']);
  assert.deepEqual(bad('Set `read.mood`.'), ['read.mood']);
  assert.deepEqual(bad('`storage.purge.clock`'), ['storage.purge.clock']);
  assert.deepEqual(bad('Set the Iceberg table property `schema.name-mapping.default`.'), []);
  assert.deepEqual(bad('Set `spark.indextables.schema.name-mapping.default`.'), ['schema.name-mapping.default']);
});

// @spec SITE-GEN-CFG-010
test('settings the export lacks are in the reference, and none of them is in the export', async () => {
  const { missingFromExport } = await import('../scripts/lib.mjs');
  assert.throws(() => missingFromExport({ 'read.mode': 'x' }, ['read.mode']), /read\.mode/);
  const page = readFileSync(new URL('../src/content/docs/reference/configuration.mdx', import.meta.url), 'utf8');
  assert.match(page, /^- `storage\.credentials\.accessCheckTtlSeconds`: /m);
});
