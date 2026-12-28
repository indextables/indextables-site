---
title: Keep a companion in sync
description: Incremental sync, the watermark, scheduled and streaming runs, and what happens when a sync is interrupted.
sidebar: { order: 5 }
lid:
  reviewed: aa00f0b
  fingerprint: f2030dfd46e9
  class: derived
  cites: [SPARK-SYNC-INC, SPARK-SYNC-WM, SPARK-SYNC-DIFF, SPARK-SYNC-STRM, SPARK-SYNC-CMT, SPARK-SYNC-PLAN, SPARK-SYNC-DEL, SPARK-SYNC-META, SPARK-SYNC-CMD, SPARK-MNT-DROP, CORE-DW-OUT, SPARK-SYNC-RNM, SPARK-SYNC-VAL, SPARK-SYNC-PART, SPARK-SYNC-SRC]
  docs: [spark/companion-sync/reconcile/reconcile-design.md#Watermark, spark/companion-sync/run-modes/run-modes-design.md#Streaming]
engine: [spark]
---

Sync applies source changes to a companion. Between syncs, new rows can be missing and deleted rows can still appear. Even [read-time deletes](/guides/companions/deletes/) use information recorded by a sync. For a Delta source, a read can also [include the changes since the last sync](/guides/companions/unsynced-rows/). If a [dual write](/guides/companions/dual-write/) reports a trailing companion, sync it to pick up the committed rows.

Run the build command again to sync. The companion remembers the columns, the indexing modes, the catalog and the `WHERE`. Even with no new data files, a sync can commit metadata to advance the watermark or finish a change of delete mode.

## Incremental and full

| | Incremental | Full reconciliation |
|---|---|---|
| Reads | Source changes since the watermark | The source's whole file list |
| Used when | A Delta or Iceberg companion has a watermark | First build; Parquet sources; the watermark's version is gone; the gap is too large; you pass `FULL` |
| Result | Identical | Identical |

Both index new files and replace index files affected by removals or changes to deletes. That can mean re-indexing unchanged source files that were grouped together with a changed or removed file.

## The watermark

The watermark is the Delta version or Iceberg snapshot fully covered within the sync scope. It is stored in the companion's own transaction log.

- It advances only in a sync's **last** commit, after every earlier commit succeeded.
- If a sync fails before the last commit, the watermark stays where it was. If the error says the outcome of the last commit is unknown, the watermark may already have advanced.

## Interrupted syncs

Run the same command again, without `FROM VERSION` or `FROM SNAPSHOT`. It resumes from the recorded watermark and takes earlier commits into account.

## What readers see meanwhile

A sync of a companion that is already synced normally publishes everything in one commit. A reader finds the last synced version or the new one. If the commit outcome is unknown, the new version may already be visible even though the command reported an error.

**In these cases a reader can find rows missing, or some rows twice, until the sync has ended:**

- **The first build** publishes as it goes. Do not query the companion before the command has ended. If the build fails on its way, a query returns the part that was indexed, without a warning.
- **A very large change** is published in parts: when more than 20,000 index files are added and removed together, when the change fills about 256 MiB of log, when it takes most of the time that a purge leaves unpublished files, or when the driver has no memory to hold it. The command says so in its result and in the log.

If such a run fails, what it had committed stays visible. Sync again before you query the companion.

## Run it on a schedule

Run the command from any scheduler. Use `DRY RUN` to see what a sync would do:

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  AT LOCATION 's3://my-bucket/events/_indextables'
  DRY RUN;
```

## Run it continuously

```sql
BUILD INDEXTABLES COMPANION FOR ICEBERG 'analytics.events'
  CATALOG 'prod' TYPE 'rest'
  AT LOCATION 's3://my-bucket/indexes/events'
  WITH STREAMING POLL INTERVAL 30 SECONDS;
```

The command stays running on the calling thread. On each poll it checks the source's version or snapshot and syncs when it has moved. A Parquet directory has no version, so every poll syncs it.

- Each cycle is a complete sync with fresh catalog connections and credentials, so the loop survives credential rotation and source rewrites.
- Driver memory does not grow over time; only counters are kept between cycles.
- Failed cycles back off. After `companion.stream.maxConsecutiveErrors` failures in a row the loop ends with an error.
- The loop ends without error when its thread is interrupted or the Spark context stops.
- A streaming run returns no rows. It reports through metrics and logs.
- **Use one companion for each `WHERE`.** A companion stores one condition. Two streams with different conditions on one companion each compare the whole source at every poll.

## After renaming the source table

A companion built from a table name records that name, and a sync given a different name fails. If the source table was renamed in its catalog, record the new name:

```sql
SET INDEXTABLES COMPANION SOURCE 'main.logs.events_v2'
  AT 's3://my-bucket/indexes/events' DRY RUN;

SET INDEXTABLES COMPANION SOURCE 'main.logs.events_v2'
  AT 's3://my-bucket/indexes/events';
```

The statement checks that the new name is the same table at the same location before it commits, and changes no index file. A different table is refused. It works for Delta and Iceberg companions that were built from a table name. A Delta companion also needs the [Unity Catalog credential provider](/guides/catalogs/unity-catalog/). If a custom storage endpoint is configured for the source, the statement is refused; rebuild the companion instead. Stop any streaming sync that uses the old name, then start it again with the new one.

## After moving the source table to another catalog

This is about a table whose files stay where they are.

- **Built from a path**: nothing changes.
- **Iceberg**: if the namespace and table name are the same in the new catalog, name that catalog in the `CATALOG`, `TYPE` and `WAREHOUSE` clauses of the next sync. A different table under the name is refused.
- **Delta, built from a name**: the catalog is part of the recorded name, and the statement above refuses a name in another catalog. Build a new companion from the new name.

## After an update of IndexTables

Sync each companion of a **Parquet folder** once after you move to a newer version. The sync corrects column types that an older version recorded, without indexing the rows again. Until then, a filter on a `CHAR` column or an `IS NULL` can miss rows. See [Parquet companions](/guides/companions/parquet/#after-an-update-from-an-older-version).

## When a rebuild is needed

A sync follows new and removed files, and accepts a column whose type became wider, such as `int` to `bigint`. It fails before committing anything, and the error says so, when:

- an indexed column was dropped or renamed, or its type changed in any other way;
- the members of an indexed struct changed;
- the source's partition columns changed;
- the path or name now holds a different table;
- the command gives a different column list, indexing mode or fast-field choice than the companion was built with.

To rebuild, run the build command with a new, empty location, then point readers and [links](/guides/catalogs/companion-links/) at it. The source table is not touched. Keep the old companion until the new one is in use.

## Limiting what is indexed

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  WHERE day >= DATE '2026-10-01'
  AT LOCATION 's3://my-bucket/events/_indextables';
```

`WHERE` takes a [condition on the source's partition columns](/guides/maintenance/overview/#conditions-on-partitions). On a source without partition columns it is refused. The companion remembers the condition; `WHERE ALL` clears it. A sync with a changed condition reconciles fully. Write fixed dates: `DATE 'today'` would mean another day at each sync. Times are safest with their zone, such as `TIMESTAMP '2026-10-01 00:00:00+01:00'`.

**The companion is current only inside the condition.** The other partitions stay as the last sync that covered them left them, or empty if none did. A query that reaches them returns old rows, or none, without an error. So repeat the condition in your queries, or sync once with `WHERE ALL`.

Add `INVALIDATE ALL PARTITIONS` to also check the index files outside the predicate and remove those whose source files are gone. Index files whose source files still exist are kept. It forces a full reconciliation.

## Tuning

| Key (`spark.indextables.companion.`) | Controls |
|---|---|
| `sync.batchSize` | Indexing groups per Spark job |
| `sync.maxConcurrentBatches` | Jobs running at once |
| `writerHeapSize` | Memory for building one index file |
| `schedulerPool` | The Spark fair-scheduler pool sync jobs run in |

Defaults are in the [configuration reference](/reference/configuration/).

## After dropping partitions

`DROP INDEXTABLES PARTITIONS` on a companion clears its watermark, so the next sync reconciles fully and **brings the dropped partitions back** if they still exist in the source. To keep them out, delete the rows in the source, or use a `WHERE` clause on the build.

## After restoring or copying the source

If the source table was restored from a file backup, or copied to another bucket, run the sync once, without `FROM VERSION`. It compares all files and indexes only those that differ. Until then, reads of rows that are not synced yet and dual writes can fail, or miss the change for up to an hour. Delta's own `RESTORE` and `REPLACE TABLE` need nothing special.

If the sync says that the companion `must be rebuilt`, for example because the restored table is older than the last sync, build a new one at a new location. Stop the syncs before you put files of a source back, and run the next one with `FULL`.
