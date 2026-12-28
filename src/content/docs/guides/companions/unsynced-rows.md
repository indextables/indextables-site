---
title: Read rows that are not synced yet
description: Include the changes a Delta table received since the companion's last sync, and know when such a query is refused.
sidebar: { order: 9 }
lid:
  reviewed: aa00f0b
  fingerprint: db3752d46675
  class: derived
  cites: [CORE-TAIL, SPARK-RD-TAIL]
engine: [spark]
---

A companion shows its source as of the last sync. For a companion of a **Delta** table, a query can also include what changed in the source since then: added rows are read from the source's Parquet files, and deleted rows are left out.

```python
spark.conf.set("spark.indextables.read.companion.unsyncedTail", "true")
docs = spark.read.format("indextables").load("s3://my-bucket/indexes/docs")
docs.createOrReplaceTempView("docs")
```

Set it in the session or as an option of one read. It is off unless you turn it on, and a read then returns the rows of the last sync.

**Load a new DataFrame to see later Delta commits.** A DataFrame keeps the source changes its first query found. If you set `spark.indextables.read.companion.unsyncedTail.maxStalenessMs` above zero, a fresh read can reuse the changes an earlier read found within that many milliseconds. See the [configuration reference](/reference/configuration/). Reload before temporary storage keys expire, too, because a DataFrame keeps the keys it was loaded with. After that its first action fails with `The unsynced tail of table … cannot be read`, and a sync does not help.

A query never leaves the newer rows out silently. When it cannot include them it fails, and the error names the reason and the two ways out: sync the companion, or turn the setting off and read the rows of the last sync.

New rows are not indexed, so finding them means reading their files. The setting closes the gap between two syncs. It does not replace [syncing](/guides/companions/sync/).

New source columns stay absent until you sync. Before then, even the new rows show only the columns the companion already knows.

If maintenance, such as a merge or `CHECKPOINT INDEXTABLES`, writes a checkpoint of the companion while a sync is running, reads with the setting on can fail until the next sync. Run the sync again.

## Only Delta sources

A read of an **Iceberg** companion with the setting on fails, also right after a sync. On a companion of a **Parquet** directory the setting does nothing: the read returns the rows of the last sync, without a message. Leave the setting off and sync those companions.

## Counts and other aggregates

New rows are not in the index, so the index cannot add them up. While there are changes that are not synced yet, only counts of whole partitions are normally answered, from metadata:

```sql
SELECT count(*) FROM docs;                                -- answered
SELECT region, count(*) FROM docs GROUP BY region;        -- answered: region is a partition column
SELECT id, body FROM docs WHERE body indexquery 'fox';    -- answered: rows, not an aggregate
SELECT count(*) FROM docs WHERE body indexquery 'fox';    -- fails
SELECT max(id) FROM docs;                                 -- fails
```

Even a count of whole partitions can fail after a `DELETE`, `UPDATE` or `MERGE` that rewrote files without deletion vectors, because Delta's log then does not say how many rows a removed file held.

Sync the companion, or let Spark compute the aggregate from the rows:

```python
spark.conf.set("spark.indextables.read.companion.unsyncedTail.declineAggregatePushdown", "true")
```

Spark then reads every row that the filters match, from the index and from the new files. That is much more work than the same aggregate after a sync.

## Companions with a `WHERE` clause

`BUILD INDEXTABLES COMPANION … WHERE <partition condition>` brings only those partitions up to date. **The other partitions stay as the last sync that covered them left them, or empty if none did.** Without the setting, a query returns that mix with no error. So filter on the synced partitions, or build without `WHERE`, when the answer has to match one version of the source.

With the setting on, a query promises the source's current rows. It is answered only when its own filter keeps it inside the synced partitions:

```sql
-- The companion was last synced with WHERE region = 'us'
SELECT id, body FROM docs WHERE region = 'us' AND body indexquery 'fox';  -- answered
SELECT id, body FROM docs WHERE body indexquery 'fox';                    -- fails
```

The second query fails before it returns anything, even if nothing changed since the last sync. Repeat the companion's condition in the query, or sync every partition once with `WHERE ALL`. A companion without a `WHERE` needs no such filter.

- A filter that selects fewer partitions works too: one of the values, a narrower range, or an `OR` of such filters.
- A condition on a **timestamp** column is never recognized, because its text means another instant in another time zone. Nor is a condition that selects the missing values of a text column, such as `region IS NULL`.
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

## Other reasons for a refusal

| Cause | Do this |
|---|---|
| More than 100 source commits, 10,000 changed files or a plan of 64 MiB since the last sync | Sync more often, or raise `spark.indextables.read.companion.unsyncedTail.maxCommits`, `.maxPaths` or `.maxPlanBytes`. The error names the one |
| An indexed column of the source was removed, renamed or got another type | Sync. If the sync refuses the change too, build a new companion |
| Delta has already deleted a commit file that the read needs | Sync |
| The source was restored from a file backup, or copied | [Sync once](/guides/companions/sync/#after-restoring-or-copying-the-source), right after the restore: a read can miss the change for up to an hour |
| The source's commits are managed by a catalog | A sync does not help. Turn the setting off |
| `spark.indextables.companion.tableRootDesignator` is set as well | Unset one of the two |
