# Generators

## Context and Design Philosophy

Some product facts are still moving upstream: configuration keys and defaults, and which features are complete. Writing them by hand guarantees they go stale. `scripts/generate.mjs <upstream-dir>` writes three pages from upstream files at the pinned commit. Their frontmatter carries `lid.class: generated`, and they are committed so that a re-pin shows their changes as a reviewable diff.

## Configuration reference

Source: `docs/reference/config-registry.json` at the pinned upstream commit. The generator reads the committed export of the key registry, showing names relative to `spark.indextables.`, literal defaults and their descriptions, aliases, ranges, enum values and scope behavior. Key and family entries are grouped by the export's sections; family entries use `*` for their chosen suffix. No-op keys are listed separately as accepted and ignored. Streaming read options appear in their own section as bare option names, separate from session configuration keys.

The export names a key and its values but not its purpose, and a reader who meets `read.batchQueueDepth` in a table learns nothing from its default. `data/config-descriptions.yaml` holds one sentence per key or family saying what the setting does, written from the requirements the entry cites. The generator prints it beside the key. The sentence states no default, because the row already does. A key without a sentence, or a sentence for a key the export no longer has, fails the generator, so a re-pin that adds or removes a setting cannot leave the table silent or stale.

The table has three columns: the key, its default, and one cell with the sentence followed by type, range, values, aliases and scope. The names are long, and with a column for each fact the default lay outside a normal window, and only the names were visible on a phone.

The page cites the registry contract and the requirement groups named by the export's entries. A group drops the final numeric suffix of a requirement ID. A prefix already naming a group stays intact. This keeps the citation list short while covering changes to the behavior of individual keys, including keys governed outside configuration. Registration alone does not establish feature availability.

An option of the companion lookup catalog has the scope `lookupCatalog`. It is written under the catalog's own name and not under `spark.indextables.`, so its note says so.

A process-scoped entry's note says what a later differing value does, from the export's process kind: it fails (`fails`), is ignored with a warning (`warns`) or is ignored without a check (`ignores`), and where the value comes from. A process kind or source the generator does not know is a change of shape, not a note to leave blank.

The product accepts a few settings that its export does not list. `data/settings-outside-registry.yaml` holds each with one sentence, and the page shows them in a section of their own. When the export gains one of them, the generator fails until it is removed from that file.

The generator accepts export format 1 and requires at least 100 key or family entries. It fails when the format changes or the export contains fewer entries, rather than generating a partial reference.

Guides name a key and link here. The content design says when a guide also states a default.

## Availability matrix

Source: `data/availability.yaml`, a list of features with engines, cited upstream prefixes, a link and an optional limit note. The status of a row comes from the markers of its cited requirements: Available when at least one is implemented, Planned when none is and at least one is an open gap, Deferred when all are deferred. A feature delivered by roadmap slices that are not all complete would read as finished under that rule, so a row may name its `slices`, and the generator reads the `Completed slices:` and `Started slices:` lines of upstream `docs/decisions/implementation-roadmap.md`: such a row is Available only when every named slice is completed, Partial when some requirement is implemented and at least one named slice is completed or started, and Planned otherwise. Each roadmap line is read as upstream's own `spec-check.py` reads it: a comma-separated list that may be empty and may end in a period; an entry that is not a number fails the generator. The Limits column holds the row's note: a limit a user would meet, such as a source or an engine that is not covered. It gives no count of open requirements. Most open requirements refine behavior inside the product or its tests, so a count beside a finished feature reads as missing work and tells a reader nothing to act on; the counts stay on the specification page. A row is something a user can use or choose; a change inside the product that gives a user nothing new has no row. A Partial row must have a note, because the status alone does not say which part is usable. A row may set `force: planned` where upstream gates a feature outside its specs (Azure and GCS writes), or where only internal parts of it exist; the note then says why. A row names no slices once the release documents list the feature as working, also while its slice stays open for work that a user does not see. The page names the release and links the known limits, because a badge cannot tell in which case a feature gives another result than expected.

## Specification browser

One page listing every upstream segment with counts of implemented, open and deferred requirements, its requirement groups, and a link to the specs file at the pinned commit. The page says that an open requirement is not the same as a missing feature and points to the availability matrix.

## Hand edits

The generator records a hash of every page it writes in `upstream/snapshot/generated.json`. The site check compares each generated page with its hash, so an edit made by hand fails the check without needing the product checkout.

## Decisions & Alternatives

| Decision | Chosen | Rejected and why |
|---|---|---|
| Configuration registry source | Read the committed JSON export | Parsing the Scala registry couples the generator to source syntax that changes; the export is the upstream's tested contract (SPARK-CFG-REG-007) |
| Purpose of a key | A site file of one sentence per key, checked for completeness | Copying the upstream design's table cells: they are notes between design documents, not text for a reader. Leaving the column out: the page is then the only place that names most keys, and it does not say what they do |
| Commit generated pages | Yes | Generating only at build time needs upstream access in every build and hides the diff from review |
| Limits of a feature | A written note | A count of open requirements: it reads as unfinished work on features that are complete for a user |
| Availability rule | Available when any cited requirement is implemented | "Planned when any is open" marks finished features as planned because of internal refinements |
| Error catalogue | Not generated yet | Upstream error texts are spread across specs without a common form; a pattern parse would be unreliable |
