# Content

## Context and Design Philosophy

Pages are Markdown or MDX files under `src/content/docs/`. Their frontmatter is typed by the content collection schema, so a page with missing or malformed link data fails the build.

## Page classes

| Class | Written by | Cites | On drift |
|---|---|---|---|
| generated | `scripts/generate.mjs` | Always | Regenerated |
| derived | A person or agent, from cited requirements | Always, at least one | Redrafted and re-stamped |
| authored | A person | Only where it claims product behavior | Reviewed if it cites |

## Frontmatter

`lid` (class, cites, docs, reviewed, fingerprint), `engine` (which engines the page applies to; empty means engine-neutral), `status` (`available`, `planned`, `deferred`, `changing`), `legacy` (written for 0.5.x) and, for blog posts, `date`.

Every content page supplies a unique plain-language description of 70 to 160 characters based on its content. Generated pages receive descriptions from their generator. Archived documentation carries 0.5.x in the search title and description and uses its own archive URL as canonical.

## Volatile areas

Upstream is still changing some areas. The site handles them by rule, not by judgement page by page:

- **Defaults** are listed on the generated configuration reference. Another page names the key and links to it. It states the value too only where a reader who does not know it gets an incomplete result, loses data or cannot act on a message: the row limit of a plain query, the times after which a purge may delete a file, the sizes beyond which a sync is published in parts. The defaults of SQL clauses, which that reference does not list, stand in the SQL reference. A re-pin that changes such a value changes the page.
- **Performance**: describe speed by mechanism, such as an index lookup replacing a scan. The known limits page gives the measured general-wildcard `LIKE` comparison from the alpha notes with the amount of data, storage and sync state. Legacy performance figures are labelled with the release they describe.
- **Areas still changing** (clustering, profiling output and span names, the credential access-check model) get a page with `status: changing` that states what is settled and nothing else.

## Sources of a statement

A page rests on the pinned commit of the product: its designs and requirements, and its user documentation (`README.md`, `docs/alpha.md`, `docs/user/`). The user documentation says what a user sees, the known limits included, and is written for the release; a page does not promise more than it does.

## Known limits

`reference/known-limits` collects what can give wrong, missing, doubled or old rows without an error, what destroys data, and what is refused most often, each with what to do. The guides explain the same limits where they apply. The home page, Install, the task index and Availability link to it, because a reader who meets such a limit gets no message that would lead there.

## The release

The site describes one release. `data/agent-facts.yaml` names it, and every page that names a pre-release of the current product names the same one, in the form of the release tag or, for a Python wheel, in Python's form (`0.7.0a1` for `0.7.0-alpha.1`). Links to the files of the release and to its example programs use the release tag. Links to requirements use the pinned commit of `upstream/lock.yaml`. So a new release changes the version in one file, the pages the check then lists, and the pin.

## Prepared pages

A page can be written before its feature is on the pinned commit, so that it is ready when the feature lands. Such a page has `status: planned`, opens by saying that the feature is not available yet, and rests on the user documentation of the product branch that holds the feature. Prepared pages come in a commit of their own, so that they can be held back.

## Setting names

A page that names a setting sends the reader to the configuration reference, so the reference must hold that name. The site check reads the names from the generated reference and looks for every `spark.indextables.…` name on a page, and for every short name in a code span whose first part is a section of the settings. A name with `*` or `<…>` stands for the names it matches; a prefix stands for the names under it. A `planned` page is left out of this check, because the settings of its feature are not in the reference yet; the check applies once its status changes. Iceberg’s `schema.name-mapping.default` is an Iceberg table property so it is excluded when written without the IndexTables prefix. The open prefix `storage.*` covers no particular name, because it would accept any misspelling under it.

## Legacy content

The six blog posts of the 0.5.x site are kept under `/blog/` with `legacy: true`, which shows a notice that the post predates the rebuild and links to the migration guide. Each keeps its date, authors and tags, shown under the title. The posts had no images. Keep release-specific claims in their historical context, remove unsupported claims in the welcome post, and correct misleading access guidance.

The documentation of the 0.5.x site is archived under `/0.5/docs/`, at the same paths it had under `/docs/`, with the same notice. Archive pages are left out of site search and of `llms-full.txt`, so a reader or an agent looking for current behavior does not land on them; `llms.txt` lists them under a heading that says what they are.

A legacy page with performance figures opens with a line stating that they apply to the older release and were not measured again for the current release.

## Feeds

`/blog/rss.xml` and `/blog/atom.xml` are the addresses the 0.5.x site used, so existing subscriptions continue. Entry identifiers are the old post addresses (without a trailing slash); a reader that already holds a post does not show it again.

## Redirects

`data/legacy-sitemap.txt` is the sitemap of the 0.5.x site. `data/redirects.yaml` maps old paths to this site: a path with a current counterpart goes to it, a documentation path without one goes to its archived copy, and tag, author and archive listings go to the blog index. The site check fails if a sitemap path is neither a page nor a redirect. Blog posts keep their slugs and need no redirect.

## Honest status

A page marked `available` must rest on at least one implemented requirement. A page whose cited requirements are all open or deferred is marked `planned` or `deferred`.

## Examples

Examples are written from upstream designs, requirements and tests. Running the quickstart examples in CI against a product build is a launch criterion and needs read access to the product repository.

## Before launch

The site is deployed from `main` to `preview.indextables.io` for as long as the product's releases are pre-releases (alpha, beta). It moves to `www.indextables.io` with the first release without such a suffix; until then the address `www` keeps the 0.5.x site. `data/launch.yaml` holds one flag, `launched`. While it is false, `/robots.txt` disallows every path and every page carries `noindex, nofollow`, so the preview does not compete with the live 0.5.x site in search results. Setting it to true, and naming the new host in `CNAME`, is part of that move.

## Positioning rules

- Both engines are first-class. Examples that work in both show both.
- Standalone and companion tables get equal weight. No general statement says the index sits "next to your data"; that is true only of companions.
- "Search" does not mean only text search. Exact match, range lookups and aggregates are presented as things the index answers.

## Comparison with other products

`why/compare` helps a reader choose between IndexTables and other ways to find rows: search servers, Delta Lake and Iceberg with their own data skipping, warehouse search indexes, and plain Parquet with Spark. It compares mechanisms, not speed. For each kind it says how rows are found, where the data lives, what runs all the time, when new rows are found, what it does better than IndexTables, and when to choose it. It states the cases where IndexTables is the wrong choice as plainly as the others.

A statement about another product rests on that product's current official documentation. It carries a footnote with the address of the page and the date it was read; what cannot be confirmed there is left out. The footnotes are the list of sources, so the same form works on any page that quotes an outside document. Products are named only to identify them.

## Project status

`why/project-status` says what Alpha means, what may change, what a user can rely on, where to report a problem, how versions work and how security fixes are made. It states only policies that the product's own documents hold (`SECURITY.md`, `CONTRIBUTING.md`, `docs/alpha.md`), or that they hold none, and gives no dates. It names what the release leaves out that a reader is most likely to expect. The pages where a newcomer decides whether to adopt link to it: the home page, Why IndexTables, the comparison, Install, the task index and Availability.

## Decisions & Alternatives

| Decision | Chosen | Rejected and why |
|---|---|---|
| Still-changing areas | A short page marked `changing` | Omitting the page hides that the feature exists; writing it fully means rewriting it |
| Sources of outside facts | Footnotes with a link and a date, checked | A plain list of links at the end: a reader cannot tell which statement rests on which page |
| Comparison without measurements | Describe what each mechanism implies | Waiting for benchmarks leaves a newcomer without the most common answer; quoting other parties' figures compares different set-ups |
| Old blog text | Preserve the releases and their context, with corrections for access guidance and unsupported welcome claims | Rewriting the posts for the current release loses their original context; dropping posts breaks inbound links |
