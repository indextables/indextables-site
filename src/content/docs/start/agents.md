---
title: For AI agents
description: "What a coding agent or assistant needs to use IndexTables correctly: where to read, the shortest working recipes, the usual mistakes, and what never to do."
sidebar: { order: 5 }
lid:
  reviewed: aa00f0b
  fingerprint: f949e227ec37
  class: derived
  cites: [SPARK-RD-IQ, SPARK-RD-MODE, SPARK-WR-MODE, SPARK-CFG-CORE-610, SPARK-CFG-KEY, CORE-FM-MODE, SPARK-RD-AGG, SPARK-SYNC-CMD, SPARK-MNT-GEN, SPARK-MNT-PRG, SPARK-CAT-DDL, SPARK-OPS-STATUS, SPARK-NB-ERR, DF-AD-IQ, DF-AD-FAC]
engine: [spark, datafusion]
---

This page is for a program that writes or runs IndexTables code for someone, and for the person who sets one up. It stands alone: the recipes below are complete, once Spark has the [two jars](/start/install/).

## Where to read

| Address | Use it for |
|---|---|
| [`/llms.txt`](/llms.txt) | The list of pages, most needed first |
| Any page with `.md` in place of the last `/` | One page as Markdown |
| [`/llms-full.txt`](/llms-full.txt) | The whole documentation in one file |

Each page's front matter gives its `status` and the version it `applies_to`. Do not rely on a page whose status is `planned` or `deferred`. Read [known limits](/reference/known-limits/) before you rely on a result. Pages under `/0.5/` and `/blog/` describe an older version; its class names and settings are different.

## Set up a session

These settings must be there when the application starts. Without the first, the SQL does not parse. The second names a disk cache; without one, queries are refused, unless the executor has a writable `/local_disk0` or you set `spark.indextables.cache.disk.enabled=false`.

```python
from pyspark.sql import SparkSession

spark = (SparkSession.builder
  .config("spark.sql.extensions", "io.indextables.extensions.IndexTablesSparkExtensions")
  .config("spark.jars", "indextables-spark-4.2_2.13-0.1.0-alpha.1.jar,arrow-c-data-19.0.0.jar")
  .config("spark.indextables.cache.disk.path", "/data/indextables-cache")
  .getOrCreate())
```

If a session is already running, as in most notebooks, `getOrCreate()` cannot add the jars or the extension: set them in the cluster's configuration and restart.

[Install](/start/install/) has the commands that download and check the two files. For Spark 3.5 they are `indextables-spark-3.5_2.12-0.1.0-alpha.1.jar` and `arrow-c-data-12.0.1.jar`. There is no Maven or PyPI package.

On Spark 4.2, tables used **by name** need one more setting: `spark.sql.catalog.spark_catalog=io.indextables.spark.catalog.IndexTablesSessionCatalog`. If the session uses [Delta's or Iceberg's catalog](/guides/catalogs/delta-and-iceberg/) there, keep that one.

Pages often shorten a setting's name. In code, write it in full: `read.mode` is `spark.indextables.read.mode`. Without the prefix, a read or write option fails, and a session setting is only warned about.

## Recipes

### Create a table and add to it

```python
root = "/data/agent-demo"

df = spark.createDataFrame(
    [(1, "connection timeout", "ERROR"), (2, "request served", "INFO")],
    "id INT, message STRING, level STRING")

(df.write.format("indextables")
  .option("spark.indextables.indexing.typemap.message", "text")   # searchable by word
  .mode("append")
  .save(root))
```

### Pass search text as a parameter

Never build the SQL from text that a user typed. Bind it:

```python
t = spark.read.format("indextables").load(root)
t.createOrReplaceTempView("t")

spark.sql("SELECT id FROM t WHERE message indexquery :q", args={"q": "timeout"}).show()
```

### Search, filter and count

```sql
SELECT id, message FROM t WHERE message indexquery 'timeout OR refused' AND level = 'ERROR' LIMIT 20;

SELECT level, count(*) FROM t WHERE message indexquery 'timeout' GROUP BY level;
```

### Bound an exploratory query

Spark uses exact mode by default and returns every matching row. Add a `LIMIT` for exploration. If the client cannot add one, opt into [fast mode](/guides/query/read-modes/) for plain reads.

```sql
SET spark.indextables.read.mode=fast;
SELECT id, message FROM t WHERE level = 'ERROR';
RESET spark.indextables.read.mode;
```

### Index a table that already exists

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/indexes/events';
```

Read the companion's location like any other table. Run the same statement again to sync it. For Iceberg and Parquet, see [companions](/guides/companions/overview/).

### DataFusion

```sql
CREATE EXTERNAL TABLE t STORED AS INDEXTABLES LOCATION '/data/agent-demo';
SELECT id FROM t WHERE indexquery(message, 'timeout');
```

The session needs [a few lines of Rust](/start/datafusion/) first.

## Check that it worked

- Commands return a `status`: `success`, `no_action`, `dry_run` and so on. `MERGE SPLITS` and `PURGE` return it as `metrics.status`. For a purge, [read `metrics.message` too](/guides/maintenance/purge/#what-a-purge-returns): `success` can also mean that nothing was deleted, or that the log had to be kept.
- `EXPLAIN` shows what the index answers, under `pushed` in the IndexTables scan. A `Filter` above the scan is work Spark does itself.
- After a change of settings, look in the driver's log for a warning about an unrecognized key. A misspelled key does not fail.
- `DESCRIBE INDEXTABLES ENVIRONMENT` lists versions and the settings in effect.

## Mistakes agents make

| Mistake | What happens | Instead |
|---|---|---|
| Searching a column that was not written as `text` | It finds only rows whose whole value is the word. A warning in the log names the setting | Write it as `text`; use `TEXTSEARCH` to get an error when it is not |
| Collecting a large unbounded result for a preview | Exact mode returns every matching row by default | Add a `LIMIT` |
| Using fast mode in a join, subquery or set operation | Spark refuses the query during planning | Use exact mode and add a `LIMIT` to explore |
| `count(DISTINCT x)`, `sum(a * 2)` | Refused, because the index cannot compute it | Set `spark.indextables.acceleration.policy.aggregation` to `fallback` |
| Reading a companion right after its source changed | It shows the last sync | Run its `BUILD` command first |
| `WHERE month < '5'` in a command, on a text partition | It also takes 10, 11 and 12 | [Name the partitions](/guides/maintenance/overview/#conditions-on-partitions) |
| `df.cache()` and then `indexquery` | An error | Search first, then cache |
| `indexquery` in `SELECT` or `CASE`, or on a Delta table | An error | Put it in `WHERE`, on an IndexTables table |
| `spark.conf.set` for a cache setting | It is refused; the process has already started | Set it when the application starts |
| Setting `indexing.typemap.*` on a read | It does nothing | Set it on the first write, or in the `OPTIONS` of a `CREATE TABLE` without `AS SELECT` |
| Overwriting a table without its `indexing.typemap.*` settings | The columns become whole values, and word searches find nothing | Give the settings with every full overwrite; appends can leave them out |
| Asking Spark for an older version of a table | Refused | Tell the person that Spark reads the latest version only |
| `MERGE INTO`, `UPDATE`, `DELETE` on a standalone table | An error | [Replace whole partitions](/guides/tables/write/#change-or-delete-rows). For a Delta or Iceberg table with a companion, see [dual writes](/guides/companions/dual-write/#change-or-delete-rows) |
| Quoting a table name in a command: `MERGE SPLITS 'logs.events'` | An error: a quoted string is a location | `MERGE SPLITS logs.events` |
| `PURGE INDEXTABLES` | A parse error | `PURGE INDEXTABLE`, singular |
| Clauses in another order | A parse error | The order in the [SQL reference](/reference/sql-commands/) |
| Names from 0.5.x, such as `IndexTables4SparkExtensions` | They belong to the old version | The names on this page |

## Never do this without asking the person

- **Run `PURGE`, `TRUNCATE INDEXTABLES TIME TRAVEL` or `DROP INDEXTABLES PARTITIONS`** on a table you did not create. Run it with `DRY RUN` where there is one, and show the result. `DROP` has none: show what its condition selects.
- **Run `DROP DATABASE`.** It deletes the database's folder with [every index in it](/guides/catalogs/tables-by-name/#drop-a-table-or-a-database).
- **Lower a retention, or set `purge.retentionCheckEnabled` to `false`.** Files that a running query or write needs can be deleted.
- **Repeat a write after an error that says the outcome is unknown.** An append can add rows twice, and an overwrite can delete rows of others. [Look first](/concepts/concurrency/#when-the-outcome-is-not-known).
- **Overwrite a table with rows read from the same table.** There are [rules that keep it from losing rows](/concepts/concurrency/#read-a-table-and-overwrite-it).
- **Delete a table's folder and create the table again** while anything uses it. Overwrite the table instead.
- **Delete or edit files under `_transaction_log/`**, or index files.
- **Put credentials in code, in SQL, in a table property or in a location, or set them with `spark.conf.set`.** Spark then [writes them into its event log](/guides/storage/security/#keep-keys-out-of-sparks-plans-and-event-log).
- **Quote a speed-up or a default from memory.** This site publishes no speed figures for the current version; defaults are in the [configuration reference](/reference/configuration/).

## When something fails

Match on the exception class, not on the text. [Troubleshooting](/guides/operations/troubleshooting/) lists the messages, their causes and remedies, and which errors are safe to repeat.
