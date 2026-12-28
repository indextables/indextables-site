---
title: Concurrent reads and writes
description: What a reader sees while others write, which operations can run at the same time, which fail with a conflict, and what to do then.
sidebar: { order: 4 }
lid:
  reviewed: aa00f0b
  fingerprint: 70e930831c4b
  class: derived
  cites: [CORE-TF-CMT, CORE-LOG-SNAP, SPARK-WR-CMT, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-DROP, SPARK-STR-CHG, SPARK-CFG-CORE-007, SPARK-NB-ERR-008, SPARK-NB-ERR-051, CORE-MAINT-PRG, SPARK-WR-VAL, CORE-WTX-API, SPARK-OPS-INV]
  docs: [core/table-log/table-log-design.md#Recreated roots]
engine: [spark, datafusion]
---

Any number of jobs, on any number of clusters, can read and write one table. There is no lock and no server between them. Each change is one commit to the [transaction log](/concepts/splits-and-the-transaction-log/), and a commit that would undo someone else's work fails instead.

## What a reader sees

- **One version for the whole query.** A query chooses a version of the table when it is planned and uses it to the end. Commits that land later do not change its result.
- **Whole commits only.** A write in progress is invisible. So are the files of a write that failed.
- **The newest version when the table is loaded.** A new read looks for new commits first. If you set `transaction.cache.ttl.ms` above zero, a read may use what an earlier one found within that time. Writes and maintenance always look for the newest. There are [two cases](#delete-a-table-and-create-it-again) in which another program's change is noticed late.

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

**Do not repeat the statement yet, and never repeat an overwrite without looking.** If the rows are in the table, a repeated append writes them a second time. A repeated overwrite also deletes what other jobs wrote after the first one.

Look at the table as it is now:

1. Run `CLEAR CACHE`, so that Spark does not show you rows it kept. If you cached only this table, `UNCACHE TABLE` or `unpersist()` on it is enough.
2. Run `INVALIDATE INDEXTABLES TRANSACTION LOG CACHE FOR 's3://my-bucket/events'`.
3. Load the table again with `spark.indextables.read.mode` set to `exact`, and look for rows that only this write has. Go by the rows. A version file with the number from the message proves nothing: another job may have written it.
4. If the rows are missing, wait a few minutes and look again. A request that was still on its way can arrive late.

Then compare with what other jobs did to the table since your write started.

| What you find | What to do |
|---|---|
| The rows are there | The write is done. Do not repeat it |
| The rows are missing, and no other job changed the table | The write has probably failed, but it can still arrive. Repeat it over its own partition with `replaceWhere`, so that a late arrival does no harm. If you can only append, look later whether the rows are there twice |
| The rows are missing, and another job overwrote or removed rows since | The write may have worked. Repeat it only if the rows belong in the table after that other change |
| You want to repeat an overwrite, and another job wrote since | The repeat deletes that job's rows. Write only what is missing, or run the other job again after it |

If you cannot tell your rows from others, give each write a batch ID column from now on.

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

A [streaming read](/guides/tables/streaming-source/) follows the commits of a table. Merges add nothing new to it. An overwrite or a partition drop stops it, unless you tell it to skip such commits. Stop a stream before you delete its table, or put a repaired log in its place, and start it again with a new checkpoint.

## Purge and long-running jobs

`PURGE INDEXTABLE` deletes files that the table no longer needs. A purge waits for the writes of its own Spark application to end. A write of another application leaves a marker, and while the marker holds no index file is deleted.

A query or a stream that started on an old version still needs that version's files. So choose retentions longer than your longest query, and run a purge at a quiet time. **There is one case in which a purge deletes files that a kept old version still names**: when it cannot confirm the newest checkpoint. See [when a purge can break an old version](/guides/maintenance/purge/#when-a-purge-can-break-an-old-version).

Do not run `TRUNCATE INDEXTABLES TIME TRAVEL` while a write runs that takes more than an hour. The write can then fail at its end and must be run again.

Moving or renaming the directory of a table on local disk while it is written is not supported.

## Delete a table and create it again

**Do not delete a table's folder and create a table at the same place while a write, a sync or a maintenance command runs on it.** Storage offers no lock on a location. A write that began on the old table can commit into the new one and report success, although its rows are lost. A purge that began on the old table can delete files of the new one. The same holds for a companion.

Do one of these instead:

- [Overwrite the table](/guides/tables/write/#overwrite). It replaces all rows in one commit and is safe beside other jobs.
- Create the new table at another location.
- Stop every write, sync and maintenance command on the table and wait until they have ended. Then delete it and create it again. A cancelled Spark job has ended when its tasks have ended too.

### When another program replaces a table

Nothing tells a running application that another program deleted a table and created a new one at its location. Its queries can go on reading the old table for up to an hour, fail because a file is gone, or in rare cases return a mix of the two tables.

A similar thing happens after an application with IndexTables 0.5.5 commits and then shortens the history with `TRUNCATE INDEXTABLES TIME TRAVEL` or a `PURGE`: a running application can miss those commits for up to an hour. If a query fails again and again with `the base state … does not exist`, another application has shortened the history too.

In both cases, run this in the application that still reads the old state:

```sql
INVALIDATE INDEXTABLES TRANSACTION LOG CACHE FOR 's3://my-bucket/events';
```

It does not drop rows that Spark has cached. Call `unpersist()` or run `UNCACHE TABLE` too, and then load the table again.

## Rows that Spark has cached

`cache()`, `persist()` and `CACHE TABLE` keep rows in the Spark application. IndexTables lets another query use them only when it would read storage with the same verified access.

A cached copy follows a write of the same application, also when you loaded the DataFrame before the write and cached it afterwards: from the next new read of the table on, it has the written rows.

**When a write adds a column**, a new query shows it, but the cached copy keeps the columns it was loaded with and cannot serve that query, which reads storage. `REFRESH TABLE` does not change that. Run `CACHE TABLE` again, or load the table again and cache it.

A cached copy does not follow in these cases, and then returns old rows:

| Case | Do this |
|---|---|
| Another application changed the table | `REFRESH TABLE` for a name, `unpersist()` for a DataFrame |
| You loaded one DataFrame before a write and one after it, cached the older one, and run the newer one as it is | Load it again, or run a query on it, such as `df.select("*")` |
| The copy includes [rows that are not synced yet](/guides/companions/unsynced-rows/), and Delta or another companion's write changed the source | `REFRESH TABLE` or `unpersist()` |
| On Spark 4.2, you cached a table by its [`ixt.` name](/guides/companions/dual-write/), and the source was linked to another companion or made again | `REFRESH TABLE` on the `ixt.` name |
| The session runs without the [IndexTables extension](/start/install/) | Set the extension, and load the table again |
| The cached query reads the table only in a subquery, such as `SELECT (SELECT count(*) FROM t)` | `unpersist()`, or `spark.catalog.clearCache()` |
| You changed the session's keys and collect the same DataFrame again | Load the DataFrame again |
| A [dual write](/guides/companions/dual-write/) failed and does not say what it committed | Remove the cached copy before you look for the rows |

**On Spark 3.5, a query can come back empty** when another thread replaces or removes the cached copy it uses at that moment, by a write, `REFRESH TABLE` or `unpersist()`. This is Spark's own behavior, for tables of every kind. Do not write to a table while other threads read its cached rows, or set `spark.sql.adaptive.enabled` to `false`, which avoids the empty answer.

**Handing a DataFrame to someone else hands over its cached rows**, and they outlive a permission that is revoked later. Run users who must not see each other's data in separate Spark applications.
