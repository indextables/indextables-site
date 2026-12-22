// @spec SITE-MD-INDEX-001, SITE-MD-INDEX-002, SITE-MD-INDEX-004
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { short } from '../lib/upstream';
import { agentFacts, mdUrl, origin } from '../lib/markdown';

const GROUPS: [string, string][] = [
  ['start/', 'Start here'],
  ['guides/examples/', 'Worked examples'], ['guides/query/', 'Query'], ['guides/tables/', 'Tables'], ['guides/companions/', 'Companions: an index over a Delta, Iceberg or Parquet table'],
  ['guides/catalogs/', 'Catalogs'], ['guides/storage/', 'Storage and credentials'], ['guides/operations/', 'Operations and troubleshooting'],
  ['guides/maintenance/', 'Maintenance'], ['guides/datafusion/', 'DataFusion'], ['guides/', 'Other guides'],
  ['reference/', 'Reference'], ['concepts/', 'Concepts'], ['learn/', 'Background: learn'], ['why/', 'Background: why IndexTables'],
  ['blog/', 'Blog (written for 0.5.x)'], ['0.5/', 'Documentation of 0.5.x (archive, not the current version)'],
];
export const GET: APIRoute = async () => {
  const rest = (await getCollection('docs')).sort((a, b) =>
    (a.data.sidebar?.order ?? 999) - (b.data.sidebar?.order ?? 999) || a.id.localeCompare(b.id));
  let out = `# IndexTables\n\n> Fast search and retrieval on lakehouse tables, inside Apache Spark and Apache DataFusion. Full-text search, exact match, range lookups and aggregates are answered from an index in object storage. A table is either standalone (IndexTables stores data and index) or a companion (an index over an existing Delta, Iceberg or Parquet table).\n\n`;
  out += `Version: ${agentFacts.version}. ${agentFacts.install}\n\nFacts to know before writing code:\n\n${agentFacts.facts.map((f) => `- ${f}`).join('\n')}\n\n`;
  out += `Every page is Markdown at its address plus \`.md\`. Each states its status and the requirement IDs of github.com/indextables/indextables it rests on; this index is for commit ${short}. The whole documentation in one file: ${origin}/llms-full.txt\n`;
  for (const [prefix, label] of GROUPS) {
    const items = rest.filter((d) => d.id.startsWith(prefix) || d.id === prefix.slice(0, -1));
    if (!items.length) continue;
    for (const d of items) rest.splice(rest.indexOf(d), 1);
    out += `\n## ${label}\n\n`;
    for (const d of items) {
      const status = d.data.status === 'available' ? '' : d.data.status === 'changing' ? ' (still changing)' : ` (${d.data.status}, not available)`;
      out += `- [${d.data.title}](${mdUrl(d.id)})${status}${d.data.description ? `: ${d.data.description}` : ''}\n`;
    }
  }
  return new Response(out, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
