---
title: Migrate from 0.5.x
description: What stays the same, what changed, and the steps to move a deployment from IndexTables 0.5.x to the rebuilt version.
sidebar: { order: 1 }
lid:
  reviewed: aa00f0b
  fingerprint: 9c23de14cc4d
  class: derived
  cites: [SPARK-OPS-LEG, SPARK-CFG-KEY, SPARK-CFG-SRC, SPARK-CFG-ACC, SPARK-CFG-CORE-007, CORE-CACHE-L2-610, CORE-LOG-CACHE, SPARK-RD-MODE, SPARK-RD-IQ, SPARK-SYNC-DEL, CORE-TF-PROT, SPARK-CAT-COMPAT, SPARK-SYNC-DW-010, CORE-BLD-MRG-014, CORE-CACHE-L2, SPARK-CFG-CORE-610, SPARK-CFG-CORE-613, SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-NB-PKG, DF-AD-PROV, SPARK-STR-IF, CORE-FM-JSON, SPARK-OPS-TRACE, SPARK-DW-ENT, CORE-DW-TGT, CORE-DW-OUT, CORE-STO-LOC, SPARK-CAT-DDL, SPARK-RD-SRC-001, SPARK-MNT-MRG, CORE-FM-VAL-012]
  docs: [high-level-design.md#Wire compatibility at the latest format]
engine: [spark]
---

IndexTables has been rebuilt from the ground up: one repository, an engine-neutral core in Rust, a Spark binding and a DataFusion adapter. It replaces the earlier implementation and `tantivy4java`. The first release is `0.7.0-alpha.1`.

The repository `indextables_spark` is now called [`indextables`](https://github.com/indextables/indextables). The code of 0.5.x is on its branch [`0.5.x`](https://github.com/indextables/indextables/tree/0.5.x). The releases, tags and issues of 0.5.x are still there.

The short version: **your tables stay where they are, and there is no conversion. The jar, a few settings and some answers change. Two kinds of companions must be built again.**

## Which tables carry over

This release reads and extends tables written by 0.5.0 to 0.5.5, except for these:

| Table | What to do |
|---|---|
| **A companion of an Iceberg table** | [Build it again](#companions) at a new location. Reads and syncs of the old one are refused |
| **A companion of a Parquet directory partitioned by more than one column** | The same. A sync says that it must be rebuilt |
| A companion of a Delta table with deletion vectors or column mapping | [Sync it once](#companions) before the first read. Until then reads are refused |
| A table with legacy JSON checkpoints after `TRUNCATE INDEXTABLES TIME TRAVEL` | [Write an Avro checkpoint with 0.5.4](#json-checkpoints-after-truncate) before the first write with this release |
| A column with a map keyed by dates or timestamps, or a struct with a binary member, written by 0.5.0–0.5.3 or by 0.5.4 with `write.arrowFfi.enabled=false` | Leave the column out of queries, or rebuild the table from its source without that column |
| A table with a `SMALLINT`, `TINYINT` or timestamp-without-time-zone column | Read it as it is. [Overwrite it once](#tables-that-need-one-overwrite) before the first append |
| A table with struct, array, map or JSON columns, written by 0.5.0 to 0.5.3, or by 0.5.4 with `write.arrowFfi.enabled=false` | The same. `MERGE SPLITS` of old files with newer ones is refused before that |
| A table that was appended to or overwritten with another `partitionBy` than before | Refused for reads, appends and maintenance. [Copy it with 0.5.5](#tables-written-with-two-partitionings), or overwrite all of it from another source |
| A table with a text partition value that holds a control character, ends in `/`, or holds `//`, `/./` or `/../` | The partition cannot be opened. Read it with 0.5.5, save the rows, for example as Parquet, and write them to a new table with this release |
| A table on Azure or Google Cloud | Read it with this release. Leave its writers on 0.5.5 |

## Before you start

- **Stop every 0.5.0–0.5.4 reader and writer before this release first writes to the table.** Move them to this release or 0.5.5. Once the table has been written, those older readers fail, and an append with 0.5.3 or 0.5.4 can report an error after committing. Check whether its rows are already there before retrying, or you can write them twice. 0.5.5 can keep reading and appending under [the rules below](#running-both-versions-against-the-same-tables).
- **Keep a way back.** [Copy the whole folder](/guides/maintenance/undo/#copy-a-table) of a table that matters while nothing writes to it.
- **Write down a few answers** of 0.5.5, to [compare them](#compare-the-answers) afterwards.
- **Do not purge with 0.5.5** a folder that holds companions of other tables. It can delete their index files.
- **Check the Spark version.** Clusters need Java 17 and Spark 3.5.9 or 4.2.0; a quick check also passed on 3.5.3, 3.5.8, 3.5.10, 4.2.1 and 4.3.0. Spark 3.5.0 to 3.5.2, 4.0 and 4.1 do not work yet, so a cluster with one of them stays on 0.5.5 or gets a newer Spark first. Databricks has not been tested. See [versions](/reference/compatibility/#other-spark-versions).

## Steps

1. Replace the 0.5.x jar with [the jar of this release](/start/install/), and add the Arrow C Data jar. Do not load both versions in one application.
2. Set `spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions`.
3. Use `format("indextables")` everywhere.
4. Give each executor a [disk cache](/guides/operations/caches-and-prewarm/). A writable `/local_disk0` is discovered automatically. If only executors have it, set `spark.indextables.cache.disk.path=/local_disk0` at application startup so the driver can plan queries. Set that path to a writable local folder of this release's own if the default would share a cache with 0.5.5. Without a usable cache, queries are refused unless you set `spark.indextables.cache.disk.enabled=false`.
5. Go through [the settings](#settings).
6. Run the [pre-write checks](#checks-before-the-first-write) with this release, while the tables are still unchanged.
7. Build again the companions that need it, at new locations, and point their readers there.
8. Check the [conditions in your jobs](#conditions-on-partitions), then run `BUILD INDEXTABLES COMPANION` once for each other companion.
9. [Compare the answers](#compare-the-answers).

Move one table at a time, and try the release first from a separate cluster that only reads.

### Checks before the first write

1. **Check for unregistered columns.** If two jobs first wrote to the same location at once, the table may contain both jobs' rows but know only one job's columns. Compare the column names from `DESCRIBE INDEXTABLES COMPONENT SIZES '<table-path>'` with the columns Spark sees. For a nested field, compare the part of its name before the first dot. Some older tokenized columns may not appear in the report. If you find an extra column, rebuild from the original source. Overwriting from the table's own rows would lose it.
2. **Check columns that were ever written as `text`.** If 0.5.x merged files with different indexing options, filters and searches can miss rows. In exact mode, sample distinct stored values containing letters or digits. Count the rows that match those values with `body IN (...)`, then compare with `concat(body, '') IN (...)`, using the same values. If the counts differ, overwrite the table from its stored rows with the intended indexing options before appending. If the original values were never stored, rebuild from the source.
3. **Check for escaped partition values.** For tables written by 0.5.0–0.5.3, by 0.5.4 with `write.arrowFfi.enabled=false`, or by an unknown 0.5.x version, look for codes such as `%20` in text partition values. For example, run the query below on a view of the table. If it finds escaped values, stop other writers and repair the affected partitions before appending. Otherwise `New York` and `New%20York` can become separate partitions, and filters on the original value can miss old rows. Keep the table's partitioning and indexing options when rewriting. If some values originally contained the escape codes, rebuild from the source to tell them apart.

```sql
SELECT city, count(*) FROM events
WHERE city RLIKE '%(20|22|2A|2F|3A|3C|3E|3F|5C|7C)'
GROUP BY city;
```

### Compare the answers

Run the same queries with both versions, with `spark.indextables.read.mode` set to `complete` in 0.5.5 and to `exact` here. `COUNT(*)` alone is not enough: it can be right while values or filters are not. Compare a few whole rows with every column, a count with a filter on each partition column and one with `IS NULL`, and a count for each search your applications run. Some answers change [on purpose](#behavior-that-changed-on-purpose).

## Companions

**Of an Iceberg table: build it again.** 0.5.5 did not record what this release needs to recognize files that were indexed twice, and columns that were renamed.

```sql
BUILD INDEXTABLES COMPANION FOR ICEBERG 'analytics.events'
  AT LOCATION 's3://my-bucket/indexes/events-new';
```

Repeat the `CATALOG`, `WHERE`, `INDEXING MODES` and other clauses of the old one. 0.5.5 can go on reading the old companion meanwhile. Delete its folder when nobody reads it any more.

**Of a Delta table, or of a Parquet directory with at most one partition column: sync it once in place.** This release can usually read these before the sync, with the same rows the old companion held, including any duplicates. A companion of a Delta table with deletion vectors or column mapping must finish its first sync before this release can read it.

1. Stop the 0.5.x syncs and streams of the companion.
2. Stop its readers and move them to this release. After the sync, 0.5.5 refuses most queries on a Delta companion, and some counts with a filter can count deleted rows.
3. Run the `BUILD` command and wait for `success` or `no_action`. Use `WHERE ALL` to bring every partition up to date. This changes the scope of later syncs too. If only some partitions should be indexed, give the intended `WHERE`.
4. Check a query, then restart readers and syncs with this release.

For a Parquet directory, the command of step 3 is:

```sql
BUILD INDEXTABLES COMPANION FOR PARQUET 's3://my-bucket/raw/events'
  WHERE ALL
  AT LOCATION 's3://my-bucket/indexes/events';
```

The first sync also brings two things of a Parquet directory up to date:

- **Files that 0.5.x left out.** It took only names that end in `.parquet` or `.parq`. This release takes the files Spark reads, such as `000000_0` from Hive, so counts can grow. `DRY RUN` shows what would come. A file that is not Parquet stops the sync; move it out of the directory.
- **Column types.** Until the sync, `c IS NULL` finds nothing in a column that the old companion calls required, although a file without the column has such rows. For `CHAR`, `VARCHAR` and collated columns, [compare once afterwards](/guides/companions/parquet/#after-an-update-from-an-older-version).

If readers cannot stop for the sync, build the companion at a new location and move them there when it is ready.

If the sync says that the companion must be rebuilt, build it at a new location. This can happen with a Delta table that has two or more partition columns: 0.5.5 did not keep their order. Avoid querying a legacy companion of a partitioned Delta table with a `NULL` partition value until the sync or rebuild succeeds. Its partition columns can read as `NULL` even where the source has values.

To keep 0.5.5 readers of a Delta companion for a while, set `spark.indextables.companion.deletes.readTime=false` before the first sync. It helps only as long as the source has no deleted rows in deletion vectors.

## JSON checkpoints after TRUNCATE

After `TRUNCATE INDEXTABLES TIME TRAVEL` with JSON checkpoints from 0.5.0–0.5.4, this release and 0.5.5 can fail to open the table with a missing version 0 error. With other writers stopped, start a 0.5.4 application with `spark.indextables.state.format=avro` and run `CHECKPOINT INDEXTABLES` once. Stop that application before this release first writes to the table.

## Tables that need one overwrite

An append to such a table is refused, and the error names the column. Stop the other writers, and overwrite the table once with its own rows:

```python
rows = (spark.read.format("indextables")
  .option("spark.indextables.read.mode", "exact").load(root))
(rows.write.format("indextables")
  .option("spark.indextables.indexing.typemap.message", "text")   # the table's own options
  .partitionBy("day")                                              # and its own partitioning
  .mode("overwrite").save(root))
```

After that, append to the table with this release only. 0.5.5 appends without an error, and `MERGE SPLITS` then fails.

## Tables written with two partitionings

0.5.x did not record a change of `partitionBy`, so this release cannot know where the values of the column are. Copy the table to a new path with **0.5.5**, which reads it, with `read.mode=complete` and the `partitionBy` you want. Compare the number of rows, and use the copy.

## What stays the same

- **The short name `format("indextables")`**, `indexquery`, `TEXTSEARCH`, `FIELDMATCH` and `indexqueryall`.
- **The SQL commands**: `MERGE SPLITS`, `PURGE INDEXTABLE`, `BUILD INDEXTABLES COMPANION`, `PREWARM INDEXTABLES CACHE` and the rest.
- **Most configuration keys**, under the same `spark.indextables.` prefix. Renamed keys keep their old names as aliases.
- **Old spellings**: the `TANTIVY4SPARK` keyword, the `IndexTables4Spark…` extension class names, the two old data source class names and the `tantivy4spark_*` functions still work, with deprecation warnings.

## What you must change

| | 0.5.x | Now |
|---|---|---|
| Jar | `indextables_spark` | `indextables-spark-3.5_2.12` or `indextables-spark-4.2_2.13`, and [Arrow C Data](/start/install/) beside it |
| Data source given as a class name | `io.indextables.provider.IndexTablesProvider` or `io.indextables.spark.core.IndexTables4SparkTableProvider` | `format("indextables")`. The old names are deprecated aliases |
| Session extension | `io.indextables.spark.extensions.IndexTables4SparkExtensions`, if you use this name | `io.indextables.extensions.IndexTablesSparkExtensions`, which 0.5.5 also has |
| Spark versions | 3.5; 4.0 and 4.1 builds | 3.5.9 and 4.2.0, and [some others](/reference/compatibility/#other-spark-versions). Not 3.5.0 to 3.5.2, 4.0 or 4.1 |
| Java API (`tantivy4java`) | `SplitSearcher`, `SplitCacheManager` and others | No replacement. Use Spark or the DataFusion adapter |

## Conditions on partitions

`DROP INDEXTABLES PARTITIONS`, `MERGE SPLITS` and `BUILD INDEXTABLES COMPANION` read their `WHERE` in another way. The difference shows on a partition column that is **text**, also when it holds numbers. In a companion of a Parquet directory every partition column is text.

| Condition on a text column | 0.5.5 | Now |
|---|---|---|
| `month < 5` | Takes 1 to 4 | Refused |
| `month < '5'`, over `1` to `12` | Takes 1 to 4 | **Takes 10, 11 and 12 too**, because text is compared as text |
| `month != 1` | Also takes `01` | Refused |

**Check every job that drops partitions.** Name them: `month IN ('1', '2', '3', '4')`. See [conditions on partitions](/guides/maintenance/overview/#conditions-on-partitions).

## Behavior that changed on purpose

These are deliberate. Most turn a silent wrong or slow answer into a correct answer or a clear error.

| Area | 0.5.x | Now |
|---|---|---|
| **Read mode** | Fast by default, with a cap that affected partition readers | Exact by default. Opt-in fast mode caps eligible client results and refuses joins, subqueries and set operations during planning |
| **Aggregates the index cannot compute** | Left to Spark | Refused, until you set `acceleration.policy.aggregation` to `warn` or `fallback` |
| **`indexquery` that cannot reach the index** | Could evaluate to true and return every row | Fails with an error |
| **All-columns search over a join** | Returned every row | Fails at analysis and suggests a subquery |
| **Malformed settings** | Warned and used fallback behavior | Fail before the operation runs |
| **Bucket-function arguments** | Non-literal bounds read as unbounded; extra arguments ignored | Fail at analysis |
| **Iceberg row-level deletes in companions** | Not applied | No deleted row is returned |
| **`NULL` in filters** | Two-valued shortcuts in places | SQL three-valued logic throughout |
| **Disk cache** | Optional | Needed, unless you set `cache.disk.enabled=false` when the application starts |
| **New commits of others** | A read could be five minutes behind | A new read sees the newest commit |
| **Filters on `text` columns** | `=`, `IN` and ranges returned no row, or every row | They return the matching rows |
| **Phrase search on a column indexed without positions** | Found nothing | Fails and names the column |
| **Partition folders with an empty value**, such as `city=/`, in a Parquet source | An empty text | `NULL`: use `city IS NULL` |
| **Words of 40 bytes or more** | Not indexed | Indexed up to 254 bytes, or up to [your own limit](/guides/tables/field-types/#very-long-words) |
| **`PURGE` without a trusted storage clock** | Compared file times with the local clock | On local file systems, and on S3-compatible endpoints until you [state a clock bound](/guides/maintenance/purge/#when-a-purge-deletes-nothing), succeeds and deletes nothing |
| **`MERGE SPLITS … PRECOMMIT`** | Accepted, and did nothing | Refused; remove the clause |
| **Values the index cannot hold** | Dates and timestamps before September 1677 or after 11 April 2262 were stored wrongly, without an error | The write fails and names the column. Values already stored wrongly show as other dates, centuries off; write them again from their source. Partition columns are right |
| **Credentials and endpoints as table properties** | Accepted on some paths | Every operation on the table fails until the property is removed |
| **Table names in commands** | A quoted string could be guessed to be a name | A quoted string is always a location; a name is always unquoted |
| **Entry properties as settings** | Read as settings on some paths | Never read; refused at `CREATE` and `ALTER` |

## Settings

Session-scoped keys are resolved in order: operation options, then table properties in the log, then the session, then the Hadoop configuration. Process-scoped keys are fixed per JVM from the first operation or that JVM's `SparkConf`, depending on the key; catalog-scoped keys are read per statement from the session and Hadoop configuration only. Keys are case-insensitive. See the [configuration reference](/reference/configuration/) for each key's scope and source.

| 0.5.x key | Now |
|---|---|
| `read.mode=complete` | `exact`; `complete` still accepted |
| `s3.multipartThreshold`, `s3.partSize`, `s3.maxConcurrency` | Aliases of `storage.multipart.*` |
| `cloud.maxRetries` | Alias of `storage.retry.maxRetries` |
| `aws.endpoint`, `s3.serviceUrl` | Aliases of `s3.endpoint` |
| `aws.pathStyleAccess`, `aws.forcePathStyle` | Aliases of `s3.pathStyleAccess` |
| `companion.aws.*` | Aliases of `companion.parquet.aws.*` |
| `cache.prewarm.enabled` | Alias of `prewarm.enabled` |
| `read.requireAggregatePushdown` | Maps onto `acceleration.policy.aggregation`; prefer the policy |
| Per-tier `transaction.cache.*.ttl.ms` and `.capacity` | Accepted and ignored. Use `transaction.cache.ttl.ms` and the memory and spill settings |
| `companion.parquetTableRoot` | Refused on reads. Register a table root and select it with `companion.tableRootDesignator` |
| `native.memory.enabled` | Accepted and ignored: memory accounting is always on |
| `gcp.serviceAccountKey` | Refused. Use `gcp.credentialsFile` |

Booleans written as `yes`/`no`, `on`/`off` or `1`/`0` are still accepted, with a deprecation warning.

The [configuration reference](/reference/configuration/) lists every key, its aliases, and the keys that are accepted and ignored.

## Running both versions against the same tables

0.5.5 and this release can read and append to the same standalone tables, except for [those that need one overwrite first](#tables-that-need-one-overwrite). Keep to these rules while 0.5.5 is in use. **Breaking them can lose rows, double them or bring deleted ones back, without an error.**

**In every 0.5.5 application that shares a table:**

- Set `spark.indextables.transaction.cache.enabled=false` from its start on. Without it, 0.5.5 does not see what others committed in the last five minutes, and its overwrite keeps those rows beside the new ones. To repair such a table, overwrite it with all rows that belong in it.
- **Do not overwrite selected partitions.** 0.5.5 ignores `replaceWhere` and dynamic partition overwrite without a word, and replaces the whole table. Do it with this release and `replaceWhere`.
- Keep `mergeOnWrite.enabled` off. An automatic merge in 0.5.5 can put old rows back after an overwrite or a partition drop, or duplicate rows alongside another merge.
- Do not filter on timestamps before 2001-09-09, or on date and timestamp columns that hold such old values. 0.5.5 can leave out newer rows.
- Read tables that this release has written with decimal, tokenized `text` or timestamp-without-time-zone columns with this release: the filters of 0.5.5 on them can be wrong, and it cannot read decimals back.
- Use this release to filter companions on columns left out of the index. On companions built with this release, 0.5.5 silently drops filters on columns left out by `EXCLUDE COLUMNS`, `INCLUDE COLUMNS` or `companion.skipFields`.

**Run these with this release only:** `MERGE SPLITS`, `PURGE INDEXTABLE`, `TRUNCATE INDEXTABLES TIME TRAVEL`, `DROP INDEXTABLES PARTITIONS`, `CHECKPOINT INDEXTABLES`, `REPAIR INDEXFILES TRANSACTION LOG`, and the syncs of a companion that this release has synced.

**Also:**

- Give each version its own disk-cache folder. 0.5.5's `FLUSH INDEXTABLES DISK CACHE` deletes both caches in a shared one.
- If 0.5.5 still reads a table with a `BINARY` column that both versions append to, put that column in `spark.indextables.indexing.nonfastfields` for every append with this release. Otherwise 0.5.5 can give wrong answers to `IS NULL` and `IS NOT NULL` without an error. To repair a table already affected, merge with this release until no partition holds files from both versions, or overwrite it once.
- Use the same indexing options in both versions. For a table that this release created empty, make the first write with this release too. 0.5.5 does not see a `text` column that a `CREATE TABLE` of this release chose, and stores whole values there, so give the option in every write of 0.5.5.
- After 0.5.5 has committed and shortened a table's history, a running application of this release can miss those commits for up to an hour. Run [`INVALIDATE INDEXTABLES TRANSACTION LOG CACHE`](/concepts/concurrency/#when-another-program-replaces-a-table) there.
- Keep `stats.truncation.maxLength` at its default while 0.5.5 reads a table. Never set it below 20 in a 0.5.x write or repair job: it can change recorded ranges for numbers and times, giving wrong answers in both versions. If this happened, overwrite from the table's unfiltered rows with this release.
- Once 0.5.x no longer writes to a partitioned table, run `CHECKPOINT INDEXTABLES` with this release after its first write to the table.
- 0.5.5 cannot read Variant columns, or companions with a `text_and_string` column. It cannot use the table names that this release registers either; read those tables by path.

## Going back

A standalone table that this release has written stays readable for 0.5.5, so going back means loading the old jar. Exceptions: a table with a Variant column, a companion of a Delta or Iceberg table that this release has built or synced, and a companion with a `text_and_string` column. Build such a companion again with 0.5.5 at a new location.

## New since 0.5.x

- [Dual writes](/guides/companions/dual-write/) for Delta and Iceberg tables: rows and index in one step. If the source committed, sync the companion instead of repeating the append.
- [Rows that are not synced yet](/guides/companions/unsynced-rows/), in reads of a Delta companion.
- A [DataFusion adapter](/guides/datafusion/adapter/) for Rust, and experimental reads [from Polars](/guides/polars/read-tables/).
- [Tables by name](/guides/catalogs/tables-by-name/) in Spark's session catalog, with `CREATE TABLE … AS SELECT`, `saveAsTable` and `writeTo`.
- [Iceberg and Delta row-level deletes](/guides/companions/deletes/) and incremental sync for both.
- A [Structured Streaming source](/guides/tables/streaming-source/).
- [Variant columns](/guides/tables/variant/) on Spark 4.2.
- Per-query traces and CPU profiles, and [Spark Connect](/guides/operations/spark-connect/) support.

## Not carried over

- The general-purpose Java API of `tantivy4java`.
- A Structured Streaming sink.
- HDFS.
- Table protocols older than those of 0.5.x.

## Old blog posts and the talk

[Blog posts](/blog/) from before the rebuild and the [conference talk](/why/talks/) describe 0.5.x. Their ideas hold; check commands and settings against this site.
