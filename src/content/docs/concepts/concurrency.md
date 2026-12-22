---
title: Concurrent reads and writes
description: What a reader sees while others write, which operations can run at the same time, which fail with a conflict, and what to do then.
sidebar: { order: 4 }
lid:
  reviewed: 03d51a0
  fingerprint: bfb4e5a3b046
  class: derived
  cites: [CORE-TF-CMT, CORE-LOG-SNAP, SPARK-WR-CMT, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-DROP, SPARK-STR-CHG, SPARK-CFG-CORE-007, SPARK-NB-ERR-008, SPARK-NB-ERR-051, CORE-MAINT-PRG]
engine: [spark, datafusion]
---

Any number of jobs, on any number of clusters, can read and write one table. There is no lock and no server between them. Each change is one commit to the [transaction log](/concepts/splits-and-the-transaction-log/), and a commit that would undo someone else's work fails instead.

## What a reader sees

- **One version for the whole query.** A query chooses a version of the table when it is planned and uses it to the end. Commits that land later do not change its result.
- **Whole commits only.** A write in progress is invisible. So are the files of a write that failed.
- **The latest version, or a recent one.** `transaction.cache.ttl.ms` sets how old a read's view of the latest version may be. Writes and maintenance always look for the newest. The default is in the [configuration reference](/reference/configuration/).

A DataFrame keeps the version it was given when it was loaded. To see newer data, load the table again, or use its name in a new SQL statement.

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
| **`DROP PARTITIONS`** | Conflict if the new rows are in the partitions it drops | Conflict if either change touches those partitions | Conflict if it merged files in those partitions | Conflict if both dropped the same files |

Two more cases:

- **A change of schema, partition columns or companion settings** conflicts with every write that was planned before it, appends included.
- **Two appends that index the same new column differently** conflict. The error names the column and both settings.

## When a write fails with a conflict

In Spark the error is `IndexTablesConflictException`. Its message names the version and what it changed, and `conflictingVersion()` gives the number when it is known. Nothing of the failed write is in the table, so run the job again. It then plans against the current version.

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

If the version named in the error exists and lists your files, the write succeeded. An overwrite that reads its input from somewhere else is safe to repeat.

## Read a table and overwrite it

An overwrite replaces what is in the table when the **write** is planned. The rows it writes come from the version the DataFrame had when it was **loaded**. If another job adds rows in between, an overwrite built from an older DataFrame removes them, and there is no error.

Read and write in one statement, so that both use the same version:

```sql
INSERT OVERWRITE logs.events
SELECT * FROM logs.events WHERE level <> 'DEBUG';
```

With DataFrames, load the table immediately before you write it, and make sure that nothing else writes to it meanwhile.

## Streams

A [streaming read](/guides/tables/streaming-source/) receives each append once. Merges add nothing new to it. An overwrite or a partition drop stops it, unless you tell it to skip such commits.

## Purge and long-running jobs

`PURGE INDEXTABLE` deletes files that no kept version lists. A query that started on an old version still needs that version's files, so choose a retention longer than your longest query. Files of a write in progress are protected by their age, so also choose a retention longer than your longest write.

Moving or renaming the directory of a table on local disk while it is written is not supported.
