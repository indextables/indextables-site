// Shared logic for the upstream link: snapshot, citation resolution, fingerprints, drift.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import YAML from 'yaml';

export const ROOT = new URL('..', import.meta.url).pathname;
export const LOCK = join(ROOT, 'upstream/lock.yaml');
export const SNAPSHOT = join(ROOT, 'upstream/snapshot/specs.json');
export const DOCS = join(ROOT, 'src/content/docs');
export const GENERATED = join(ROOT, 'upstream/snapshot/generated.json');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const MARK = { x: 'implemented', ' ': 'gap', D: 'deferred' };
const sha = (s, n = 12) => createHash('sha256').update(s).digest('hex').slice(0, n);

// @spec SITE-UI-LOGO-003
export function staleLogos(record, readSource) {
  return Object.entries(record)
    .filter(([source, expected]) => {
      try { return sha256(readSource(source)) !== expected; }
      catch { return true; }
    })
    .map(([source]) => source);
}

export function walk(dir, test, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, test, out);
    else if (test(p)) out.push(p);
  }
  return out.sort();
}

// @spec SITE-LINK-SNAP-001, SITE-LINK-SNAP-002, SITE-LINK-SNAP-003
export function buildSnapshot(upstreamDir) {
  const intent = join(upstreamDir, 'docs/intent');
  const specs = {};
  for (const f of walk(intent, (p) => p.endsWith('-specs.md'))) {
    const rel = relative(upstreamDir, f);
    for (const m of readFileSync(f, 'utf8').matchAll(/^- \[(x| |D)\] \*\*([A-Z0-9-]+)\*\*: (.*)$/gm)) {
      if (specs[m[2]]) throw new Error(`duplicate upstream spec ID ${m[2]}`);
      specs[m[2]] = { m: MARK[m[1]], h: sha(m[3].trim()), f: rel };
    }
  }
  const sections = {};
  const designs = walk(intent, (p) => p.endsWith('-design.md'));
  designs.push(join(upstreamDir, 'docs/high-level-design.md'));
  for (const f of designs) {
    if (!existsSync(f)) continue;
    const rel = relative(join(upstreamDir, 'docs'), f).replace(/^intent\//, '');
    const parts = readFileSync(f, 'utf8').split(/^(?=##+ )/m);
    for (const part of parts) {
      const h = part.match(/^##+ (.*)$/m);
      if (h) sections[`${rel}#${h[1].trim()}`] = sha(part);
    }
  }
  return { specs, sections };
}

export const readLock = () => YAML.parse(readFileSync(LOCK, 'utf8')).upstream;
export const readSnapshot = () => JSON.parse(readFileSync(SNAPSHOT, 'utf8'));

// A citation is a full spec ID or a prefix that ends at a hyphen boundary.
// @spec SITE-LINK-CITE-001, SITE-LINK-CITE-002
export function resolveCitation(cite, specs) {
  if (specs[cite]) return [cite];
  const p = cite + '-';
  return Object.keys(specs).filter((id) => id.startsWith(p)).sort();
}

// @spec SITE-LINK-FP-001
export function fingerprint(lid, snap) {
  const lines = [];
  for (const c of [...(lid.cites ?? [])].sort()) {
    for (const id of resolveCitation(c, snap.specs)) lines.push(`${id} ${snap.specs[id].m} ${snap.specs[id].h}`);
  }
  for (const d of [...(lid.docs ?? [])].sort()) lines.push(`${d} ${snap.sections[d] ?? 'missing'}`);
  return sha(lines.join('\n'));
}

export function splitFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { data: {}, body: text, raw: '' };
  return { data: YAML.parse(m[1]) ?? {}, body: text.slice(m[0].length), raw: m[1] };
}

/** The frontmatter `raw` with the review commit and fingerprint set, or null when `lid` is not a block mapping. */
// @spec SITE-LINK-FP-003
export function stampPage(raw, commit, fp) {
  // A hash of digits alone, or with one "e", is a number in YAML unless it is quoted.
  const text = (v) => (typeof YAML.parse(v) === 'string' ? v : `"${v}"`);
  const bare = raw.replace(/\n  fingerprint: .*/, '').replace(/\n  reviewed: .*/, '');
  return /^lid:\n/m.test(bare) ? bare.replace(/^lid:\n/m, `lid:\n  reviewed: ${text(commit)}\n  fingerprint: ${text(fp)}\n`) : null;
}

export function pages() {
  return walk(DOCS, (p) => /\.mdx?$/.test(p)).map((file) => {
    const text = readFileSync(file, 'utf8');
    return { file, rel: relative(ROOT, file), text, ...splitFrontmatter(text) };
  });
}

export function status(cite, specs) {
  const ids = resolveCitation(cite, specs);
  if (!ids.length) return 'unknown';
  if (ids.some((id) => specs[id].m === 'gap')) return 'gap';
  if (ids.every((id) => specs[id].m === 'deferred')) return 'deferred';
  return 'implemented';
}

// @spec SITE-LINK-DRIFT-001, SITE-LINK-DRIFT-002, SITE-LINK-DRIFT-003
export function drift(oldSnap, newSnap, pageList) {
  const changed = new Set(), removed = new Set(), added = new Set();
  for (const [id, s] of Object.entries(oldSnap.specs)) {
    const n = newSnap.specs[id];
    if (!n) removed.add(id);
    else if (n.h !== s.h || n.m !== s.m) changed.add(id);
  }
  for (const id of Object.keys(newSnap.specs)) if (!oldSnap.specs[id]) added.add(id);
  const affected = [];
  for (const p of pageList) {
    const lid = p.data.lid;
    if (!lid) continue;
    const reasons = [];
    for (const c of lid.cites ?? []) {
      const before = new Set(resolveCitation(c, oldSnap.specs));
      const after = resolveCitation(c, newSnap.specs);
      for (const id of before) {
        if (removed.has(id)) reasons.push(`removed ${id}`);
        else if (changed.has(id)) reasons.push(`changed ${id}`);
      }
      for (const id of after) if (!before.has(id)) reasons.push(`added ${id}`);
    }
    for (const d of lid.docs ?? []) if (oldSnap.sections[d] !== newSnap.sections[d]) reasons.push(`design section ${d}`);
    if (reasons.length) affected.push({ page: p.rel, class: lid.class, reasons });
  }
  return { changed: changed.size, removed: removed.size, added: added.size, affected };
}

// @spec SITE-GEN-AVAIL-004, SITE-GEN-AVAIL-005
export function readRoadmap(text) {
  const line = (name) => {
    const m = text.match(new RegExp(`^${name} slices:[ \\t]*(.*?)[ \\t]*\\.?[ \\t]*$`, 'm'));
    if (!m) throw new Error(`implementation roadmap's shape changed; expected a "${name} slices:" line`);
    const entries = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    for (const e of entries) if (!/^\d+$/.test(e)) throw new Error(`implementation roadmap's "${name} slices:" line has an entry that is not a slice number: ${e}`);
    return new Set(entries.map(Number));
  };
  return { completed: line('Completed'), started: line('Started') };
}

/** What the Limits column shows: the written note. A count of open requirements would read as missing work. */
// @spec SITE-GEN-AVAIL-006
export function rowLimits(row, st) {
  if (st === 'partial' && !row.note) throw new Error(`availability: the Partial row "${row.feature}" needs a note that says what is usable`);
  return row.note ?? '';
}

// @spec SITE-GEN-AVAIL-002, SITE-GEN-AVAIL-004
export function rowStatus(row, n, roadmap) {
  if (row.force) return row.force;
  const byMarkers = n.implemented ? 'implemented' : n.gap ? 'gap' : 'deferred';
  if (!row.slices || byMarkers !== 'implemented') return byMarkers;
  if (row.slices.every((s) => roadmap.completed.has(s))) return 'implemented';
  return row.slices.some((s) => roadmap.completed.has(s) || roadmap.started.has(s)) ? 'partial' : 'gap';
}

/** Whether every setting a page names must be in the configuration reference. */
// @spec SITE-CONT-KEY-001
export const namesListedSettings = (data) => data.lid?.class !== 'generated' && !data.legacy && data.status !== 'planned';

/** Every setting name of the configuration reference: rows, aliases and ignored keys, relative to the prefix. */
// @spec SITE-CONT-KEY-001
export function referenceSettings(text) {
  const names = new Set();
  for (const m of text.matchAll(/^(?:\| |- )`([^`]+)`/gm)) names.add(m[1]);
  for (const m of text.matchAll(/\. Also ((?:`[^`]+`(?:, )?)+)/g)) for (const a of m[1].matchAll(/`([^`]+)`/g)) names.add(a[1]);
  names.delete('storage.*');
  return [...names].map((n) => n.toLowerCase());
}
/** The settings a page names that the reference lacks. */
// @spec SITE-CONT-KEY-001
export function unknownSettings(text, reference) {
  const sections = new Set(reference.filter((n) => n.includes('.')).map((n) => n.split('.')[0]));
  const found = new Set();
  for (const m of text.matchAll(/spark\.indextables\.([A-Za-z0-9_.*<>-]+)/g)) found.add(m[1]);
  for (const m of text.replace(/```[\s\S]*?```/g, '').matchAll(/`([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_*<>-]+)+\.?)(?:=[^`\n]*)?`/g))
    if (m[1] !== 'schema.name-mapping.default' && sections.has(m[1].split('.')[0].toLowerCase())) found.add(m[1]);
  const known = (name) => {
    const n = name.toLowerCase();
    const prefix = n.replace(/\*$/, '');
    if (prefix === '' || prefix.endsWith('.')) return reference.some((r) => r.startsWith(prefix));
    const pattern = new RegExp(`^${n.split(/\*|<[^>]*>/).map((p) => p.replace(/[.\\+?^${}()|[\]]/g, '\\$&')).join('.+')}$`);
    return reference.some((r) => pattern.test(r) || (r.endsWith('.*') && n.startsWith(r.slice(0, -1))));
  };
  return [...found].filter((n) => !known(n.replace(/([a-z>])\.$/i, '$1')) && !known(n));
}
/** Names the hand-kept list of settings may hold only while the export lacks them. */
// @spec SITE-GEN-CFG-010
export function missingFromExport(settings, exported) {
  const listed = Object.keys(settings).filter((n) => exported.includes(n));
  if (listed.length) throw new Error(`data/settings-outside-registry.yaml: the export now lists ${listed.join(', ')}; describe it in data/config-descriptions.yaml`);
  return Object.entries(settings);
}

/** What is wrong with a page's footnotes: each must be defined and used, and give a link and the date it was read. */
export function footnoteProblems(text) {
  const prose = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const defs = new Map([...prose.matchAll(/^\[\^([^\]\s]+)\]:(.*)$/gm)].map((m) => [m[1], m[2]]));
  const uses = new Set([...prose.matchAll(/\[\^([^\]\s]+)\](?!:)/g)].map((m) => m[1]));
  const out = [...uses].filter((n) => !defs.has(n)).map((n) => `footnote ${n} has no definition`);
  for (const [n, d] of defs) {
    if (!uses.has(n)) out.push(`footnote ${n} is not used`);
    if (!/\]\(https:\/\/[^)\s]+\)/.test(d)) out.push(`footnote ${n} has no https link`);
    if (!/\bread \d{4}-\d{2}-\d{2}\b/.test(d)) out.push(`footnote ${n} does not give the date it was read`);
  }
  return out;
}
