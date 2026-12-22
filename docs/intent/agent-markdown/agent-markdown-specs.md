# Agent Markdown Specs

- [x] **SITE-MD-PAGE-001**: The build shall publish, for every page, a Markdown file at the page's path with `.md` in place of the trailing slash, and at `/index.md` for the home page.
- [x] **SITE-MD-PAGE-002**: A page's Markdown shall begin with frontmatter giving its title, URL, status, page class, upstream repository and commit, and, where present, its description, engines and cited upstream IDs.
- [x] **SITE-MD-PAGE-003**: A page's Markdown shall contain the content of every tab of the page, each preceded by its label, and shall contain no import line and no component tag.
- [x] **SITE-MD-PAGE-004**: A page's Markdown shall copy fenced code blocks unchanged.
- [x] **SITE-MD-PAGE-005**: A page's Markdown frontmatter shall state the version it applies to: IndexTables 0.5.x for a legacy page, and the source version recorded in `data/agent-facts.yaml` otherwise.
- [x] **SITE-MD-PAGE-006**: A page's Markdown shall write its own address and each link in its prose to a page of this site as an absolute address on the host named in `CNAME`, a link to a page pointing to that page's Markdown with any fragment kept.
- [x] **SITE-MD-PAGE-007**: Where a page's status is not `available`, or the page is legacy, its Markdown body shall begin with a sentence stating that status or that the page describes IndexTables 0.5.x.
- [x] **SITE-MD-PAGE-008**: A page's Markdown shall write a call-out's title as bold text and the talk embed as a link to the video stating that the talk describes IndexTables 0.5.x, and shall contain no HTML heading or paragraph tag outside code.
- [x] **SITE-MD-INDEX-001**: The build shall publish `/llms.txt` with a summary of the product and one link per page to its Markdown, with the page's description.
- [x] **SITE-MD-INDEX-002**: `/llms.txt` shall list its groups in the order starting points, guides, reference, concepts, background and 0.5.x, keep the navigation's order within a group, state the status of each page whose status is not `available`, and label the blog and archive groups as written for 0.5.x.
- [x] **SITE-MD-INDEX-004**: `/llms.txt` shall state before its first link that artifacts are built from source, and list the facts recorded in `data/agent-facts.yaml`.
- [x] **SITE-MD-INDEX-003**: The build shall publish `/llms-full.txt` holding the Markdown of every page except blog posts and the home page.
- [x] **SITE-MD-LINK-001**: Every page except splash pages shall show a "View as Markdown" link to its Markdown output in the page header.
- [x] **SITE-MD-PAR-001**: If, after a build, a page has no Markdown output, then the site check shall fail naming the page.
- [x] **SITE-MD-PAR-002**: If, after a build, an ID in a page's `lid.cites` is absent from its Markdown output, then the site check shall fail naming the page and the ID.
