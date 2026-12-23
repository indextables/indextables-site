---
title: Read rows that are not synced yet
description: Include the changes a Delta table received since the companion's last sync, and know when such a query is refused.
sidebar: { order: 9 }
status: planned
# PUBLISH-GATE unsynced-rows: publish when Slice 52 is on the pinned commit. Then set status to available, delete the first paragraph,
# and take the feature out of "What is still being built" in why/project-status.md.
# PUBLISH-GATE unsynced-rows: check whether the paragraph about a checkpoint during a sync still holds at that commit.
lid:
  reviewed: 0b30cc4
  fingerprint: 882311b571ae
  class: derived
  cites: [CORE-TAIL, SPARK-RD-TAIL]
engine: [spark]
---

**Not available yet.** This page describes a feature that is finished on a development branch and comes with one of the next versions.

A companion shows its source as of the last sync. For a companion of a **Delta** table, a query can also include what changed in the source since then: added rows are read from the source's Parquet files, and deleted rows are left out.

```python
spark.conf.set("spark.indextables.read.companion.unsyncedTail", "true")
events = spark.read.format("indextables").load("s3://my-bucket/indexes/events")
```

Set it in the session, in the table's properties, or as an option of one read. It is off unless you turn it on, and a read then returns the rows of the last sync.

A query never leaves the newer rows out silently. When it cannot include them it fails, and the error names the reason and the two ways out: sync the companion, or turn the setting off and read the rows of the last sync.

New rows are not indexed, so finding them means reading their files. The setting closes the gap between two syncs. It does not replace [syncing](/guides/companions/sync/).

If maintenance, such as a merge or `CHECKPOINT INDEXTABLES`, writes a checkpoint of the companion while a sync is running, reads with the setting on can fail until the next sync. Run the sync again.

## Only Delta sources

Companions of Iceberg tables and of Parquet directories show the rows of their last sync.

## Companions with a `WHERE` clause

`BUILD INDEXTABLES COMPANION … WHERE <partition condition>` brings only those partitions up to date. **The other partitions stay as the last sync that covered them left them, or empty if none did.** Without the setting, a query returns that mix with no error. So filter on the synced partitions, or build without `WHERE`, when the answer has to match one version of the source.

With the setting on, a query promises the source's current rows. It is answered only when its own filter keeps it inside the synced partitions:

```sql
-- The companion was last synced with WHERE region = 'us'
SELECT count(*) FROM docs WHERE region = 'us' AND body indexquery 'fox';  -- answered
SELECT count(*) FROM docs WHERE body indexquery 'fox';                    -- fails
```

The second query fails before it returns anything, even if nothing changed since the last sync. Repeat the companion's condition in the query, or sync every partition once with `WHERE ALL`.

- A filter that selects fewer partitions works too: one of the values, a narrower range, or an `OR` of such filters.
- A condition on a **timestamp** column is never recognized, because its text means another instant in another time zone.
- A condition that names a day **relative to the sync**, such as `day = DATE 'today'`, is refused whatever the query filters on. Build with a fixed date, or sync with `WHERE ALL`.
- Build such a companion with `spark.sql.parser.escapedStringLiterals` unset, its default. A companion built while it was `true` can return the wrong new rows, and a read in a session that sets it to `true` fails.

## Searches the new rows cannot answer

Each new row is checked against the query as it would be indexed. Three kinds of `indexquery` cannot be checked that way. The query then fails while it is planned, and names the part and the column, as long as a new file is left to read:

| Search | Example | Way out |
|---|---|---|
| A phrase with slop | `"quick fox"~1` | Set `spark.indextables.read.companion.unsyncedTail.allowApproximateSlop` to `true` if a few wrong or missing new rows are acceptable |
| A phrase prefix on a JSON path with an escaped dot | `payload.a\.b:"red fo"*` | See below |
| A presence test on a `text` column, in a companion with `FASTFIELDS MODE HYBRID` | `body:*` | See below |

For all three you can sync the companion, limit the query to partitions without new files, or read without the new rows.
