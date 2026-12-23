---
title: Concurrent reads and writes
description: What a reader sees while others write, which operations can run at the same time, which fail with a conflict, and what to do then.
sidebar: { order: 4 }
lid:
  reviewed: 0b30cc4
  fingerprint: 4ecac96bcff4
  class: derived
  cites: [CORE-TF-CMT, CORE-LOG-SNAP, SPARK-WR-CMT, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-DROP, SPARK-STR-CHG, SPARK-CFG-CORE-007, SPARK-NB-ERR-008, SPARK-NB-ERR-051, CORE-MAINT-PRG, SPARK-WR-VAL, CORE-WTX-API, SPARK-OPS-INV]
  docs: [core/table-log/table-log-design.md#Recreated roots]
engine: [spark, datafusion]
---

Any number of jobs, on any number of clusters, can read and write one table. There is no lock and no server between them. Each change is one commit to the [transaction log](/concepts/splits-and-the-transaction-log/), and a commit that would undo someone else's work fails instead.

## What a reader sees

- **One version for the whole query.** A query chooses a version of the table when it is planned and uses it to the end. Commits that land later do not change its result.
- **Whole commits only.** A write in progress is invisible. So are the files of a write that failed.
- **The latest version, or a recent one.** `transaction.cache.ttl.ms` sets how old a read's view of the latest version may be. Writes and maintenance always look for the newest. The default is in the [configuration reference](/reference/configuration/).

A DataFrame keeps the version it was given when it was loaded. To see newer data, load the table again, or use its name in a new SQL statement. The one exception is [a write to the table it reads](#read-a-table-and-overwrite-it).

## How a commit works

A write uploads its index files first. Then it creates the next version file, but only if no other writer has created it. If another commit came first, the writer reads that commit and decides:

- **No conflict:** it tries again at the next version, without repeating the work. It waits a little longer before each attempt and gives up after a set number, under `state.retry.*`.
- **Conflict:** it fails at once. The files it uploaded are not part of the table, and a later [purge](/guides/maintenance/purge/) removes them.

## Which operations conflict

The rows are the operation that commits second. The columns are what landed while it ran.

| Commits second | Append landed | Full overwrite landed | `MERGE SPLITS` landed | `DROP PARTITIONS` landed |
|---|---|---|---|---|
| **Append** | Both succeed | Succeeds, and its rows are added to the new contents | Both succeed | Succeeds, and its rows stay, even in a dropped partition |
| **Full overwrite** | Conflict | Conflict | Conflict | Conflict if it dropped anything |
| **`replaceWhere` overwrite** | Conflict if the new rows are in the partitions it replaces | Conflict if either change touches those partitions | Conflict if it merged files in those partitions | Conflict if it dropped files in those partitions |
| **`MERGE SPLITS`** | Both succeed | Conflict | Conflict if both merged the same files | Conflict if it dropped a file being merged |

**A write that reads its own target** is stricter: an append of this kind conflicts with any change to the table that lands while it runs, and so does a `replaceWhere` overwrite. See [read a table and overwrite it](#read-a-table-and-overwrite-it).

**A change of schema** conflicts with every write that was planned before it, appends included.

## When a write fails with a conflict

In Spark the error is `IndexTablesConflictException`; from `MERGE SPLITS` it is the cause of a `MergeSplitsException`. Its message names the version and what it changed, and `conflictingVersion()` gives the number when it is known. Nothing of the failed write is in the table, so run the job again. It then plans against the current version.

Conflicts that keep coming back mean that two jobs work on the same partitions. Ways out:

- Let writers append, and give the job that rewrites data its own time.
- Partition the table so that jobs replace different partitions with `replaceWhere`.
- Limit `MERGE SPLITS` with `WHERE` to partitions that are no longer written.

## When the outcome is not known

A commit can succeed while its answer is lost, for example in a network failure. The error then says so:

```text
The commit outcome of version 42 of s3://my-bucket/events is unknown: version 42 may or may not have been committed, so the uploaded splits are kept
```

Do not simply run an append again: if the commit landed, its rows would be in the table twice. Look first:

```sql
DESCRIBE INDEXTABLES TRANSACTION LOG 's3://my-bucket/events' INCLUDE ALL;
```

If the version named in the error exists and lists your files, the write succeeded. An overwrite whose input comes from somewhere else is safe to repeat.

## Read a table and overwrite it

A write can read the table it writes: an overwrite from a DataFrame of the same table, an `INSERT OVERWRITE` that selects from its own target, or an append of the rows that are not there yet. The write and its reads of the target then use one version of the table, the newest when the write starts.

```python
events = spark.read.format("indextables").load("s3://my-bucket/events")
# another job appends to the table here

# An overwrite indexes the table again, so repeat its indexing settings.
(events.where("NOT (level <=> 'DEBUG')")
  .write.format("indextables")
  .option("spark.indextables.indexing.typemap.message", "text")
  .mode("overwrite").save("s3://my-bucket/events"))
```

The rows of the other job are read too, and not lost. This holds by path and by name, in SQL and in DataFrames, in subqueries and joins. A DataFrame of another table keeps the version it was loaded with.

**Cached rows are written as they are.** Rows that Spark already holds are data, not a read of the table: `cache()`, `persist()`, `checkpoint()`, an RDD, or the batch of `foreachBatch`. If you overwrite a table from a cached DataFrame of that table, rows that other jobs added after you cached it **are gone**. Call `unpersist()` before the write, or load the table again. On Spark 4.2, a table read by name is read again even if it is cached.

Such a write fails, and writes nothing, in these cases:

| The error says | Cause | Do this |
|---|---|---|
| `this commit was computed from the table as it was before` | Another job added or removed files while the write ran. An append that reads its own target could otherwise insert a row twice | Run the statement again |
| `changed after the write's query read it`, with a different schema | The table has other columns or partition columns, or was created again | Create the DataFrame again and repeat the write |
| `changed after the write's query read it`, and the write starts from another version | Usually the session lacks the IndexTables extension | Load the table again. Set the [extension](/start/install/) when the session starts |
| `could not determine which tables the write … reads` | A tool started the write without a Spark write command | Use the DataFrame writer or a SQL statement |
| `have the same table id` | The write and the read use two locations that may be one table | Use the same location for both |

## Streams

A [streaming read](/guides/tables/streaming-source/) receives each append once. Merges add nothing new to it. An overwrite or a partition drop stops it, unless you tell it to skip such commits.

## Purge and long-running jobs

`PURGE INDEXTABLE` deletes files that no kept version lists. A query that started on an old version still needs that version's files, so choose a retention longer than your longest query. Files of a write in progress are protected by their age, so also choose a retention longer than your longest write.

Moving or renaming the directory of a table on local disk while it is written is not supported.

## Delete a table and create it again

Stop every write and every maintenance command on a table before you delete its files, and create a new table at the same location only afterwards. The same holds for a companion.

Storage offers no lock on a location. IndexTables checks before each commit that the table is still the one it planned for, but it cannot exclude a table that is replaced in the middle of an operation. Work that began on the old table can then reach the new one. Other running applications can also return rows of the old table for up to an hour. `INVALIDATE INDEXTABLES TRANSACTION LOG CACHE` makes an application look again.

A new location avoids all of this. To replace what a table holds and keep it, [overwrite it](/guides/tables/write/#overwrite).
