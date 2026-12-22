// Turns a page's source into plain Markdown for agents.
// @spec SITE-MD-PAGE-001, SITE-MD-PAGE-002, SITE-MD-PAGE-005
import { readFileSync } from 'node:fs';
import YAML from 'yaml';
import { short, repo, statusOf } from './upstream';
import { absolute, notice, toBody } from './agent-markdown.mjs';

export const origin = `https://${readFileSync('CNAME', 'utf8').trim()}`;
export const agentFacts: { version: string; install: string; facts: string[] } = YAML.parse(readFileSync('data/agent-facts.yaml', 'utf8'));
export const mdUrl = (id: string) => absolute(id === '' || id === 'index' ? '/' : `/${id}/`, origin);

export function toMarkdown(entry: { id: string; body?: string; data: any }): string {
  const d = entry.data;
  const fm = [
    '---',
    `title: ${JSON.stringify(d.title)}`,
    d.description ? `description: ${JSON.stringify(d.description)}` : null,
    `url: ${origin}${entry.id === 'index' || entry.id === '' ? '/' : `/${entry.id}/`}`,
    d.engine?.length ? `engine: [${d.engine.join(', ')}]` : null,
    `status: ${d.status}`,
    `applies_to: IndexTables ${d.legacy ? '0.5.x' : agentFacts.version}`,
    `page_class: ${d.lid.class}`,
    d.lid.cites.length ? `cites: [${d.lid.cites.join(', ')}]` : null,
    `upstream: ${repo}@${d.lid.reviewed ?? short}`,
    '---',
  ].filter(Boolean).join('\n');
  const note = notice(d, origin);
  return `${fm}\n\n# ${d.title}\n\n${note ? note + '\n\n' : ''}${toBody(entry.body ?? '', { origin, statusOf })}\n`;
}
