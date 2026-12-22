# Agent Markdown

## Context and Design Philosophy

Agents read documentation to act on it. HTML with navigation, tabs and scripts is a poor input; the page's own Markdown is a good one. Every page is therefore also published as Markdown, built from the same source in the same build, so the two cannot differ in substance.

## Outputs

| Output | Content |
|---|---|
| `<page path>.md` | Frontmatter (title, description, URL, engines, status, page class, cited upstream IDs, upstream repository and commit), the title, then the page body |
| `/llms.txt` | What the product is, how it is installed today, a short list of facts an agent gets wrong without them, and a link to every page's Markdown with its description, in the order an agent needs them |
| `/llms-full.txt` | Every documentation page's Markdown concatenated; blog posts and the home page are left out |

## Transformation

The body is the page source with MDX removed: import lines dropped, each tab's label written as a bold line above its content so all tabs are present, spec chips written as `[spec <ID>: <status>]`, and layout components unwrapped. A call-out keeps its title as a bold line. The talk embed becomes a link to the video that says it describes 0.5.x. Fenced code is copied unchanged.

**Addresses.** An agent often holds one page and nothing else, so a link such as `/start/spark/` has no host to resolve against. Every link to a page of this site is written as an absolute address of that page's Markdown, and `url` is absolute. The host is the one the site is deployed to, read from `CNAME`: a build for the preview address then links to pages that exist there, and moving the site moves the links.

**Standing alone.** What a reader sees around a page in HTML, an agent must find in the text. The frontmatter names the product version a page applies to, `0.5.x` for a legacy page and the current source version otherwise. A page whose status is not `available`, or that is legacy, opens with a sentence saying so in place of the badge and notice of the HTML page.

## The index

An agent reads `/llms.txt` first and may read nothing else before acting. It therefore opens with what changes an answer: that artifacts are built from source, that no package is published, and the few rules whose violation gives a wrong or refused query. Groups follow need: starting points, guides, reference, concepts, then background. Within a group, pages keep the order of the navigation. A page that is planned, deferred or still changing says so on its line. Pages about 0.5.x come last, under a heading that says they do not describe the current version.

## Parity

After a build, the site check fails when a page has no `.md` output, or when an ID in the page's `lid.cites` is missing from the Markdown output's frontmatter. Each HTML page links to its Markdown from the page header.

## Decisions & Alternatives

| Decision | Chosen | Rejected and why |
|---|---|---|
| Source of the Markdown | The page source, transformed | Converting rendered HTML back to Markdown loses tabs and adds navigation noise |
| Host in Markdown links | The deployed host, from `CNAME` | The launch address while the site is on its preview address: every link would lead to another site or to no page |
| Order of `/llms.txt` | By need, set by hand per group | Alphabetical by address: the first links an agent reads would be about clustering |
| Legacy posts in `llms-full.txt` | Left out | They describe 0.5.x and would mislead an agent reading one file |
