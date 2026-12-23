---
title: For AI agents
description: "What a coding agent or assistant needs to use IndexTables correctly: where to read, the shortest working recipes, the usual mistakes, and what never to do."
sidebar: { order: 5 }
lid:
  reviewed: 0b30cc4
  fingerprint: ed4e9c1ed4c1
  class: derived
  cites: [SPARK-RD-IQ, SPARK-RD-MODE, SPARK-WR-MODE, SPARK-CFG-CORE-610, SPARK-CFG-KEY, CORE-FM-MODE, SPARK-RD-AGG, SPARK-SYNC-CMD, SPARK-MNT-GEN, SPARK-MNT-PRG, SPARK-CAT-DDL, SPARK-OPS-STATUS, SPARK-NB-ERR, DF-AD-IQ, DF-AD-FAC]
engine: [spark, datafusion]
---

This page is for a program that writes or runs IndexTables code for someone, and for the person who sets one up. It stands alone: the recipes below are complete.

## Where to read

| Address | Use it for |
|---|---|
| [`/llms.txt`](/llms.txt) | The list of pages, most needed first |
| Any page with `.md` in place of the last `/` | One page as Markdown |
| [`/llms-full.txt`](/llms-full.txt) | The whole documentation in one file |

Each page's front matter gives its `status` and the version it `applies_to`. Do not rely on a page whose status is `planned` or `deferred`. Pages under `/0.5/` and `/blog/` describe an older version; its class names and settings are different.

## Set up a session

Both settings must be there when the session starts. Without the first, the SQL does not parse. Without the second, queries are refused.

```python
from pyspark.sql import SparkSession

spark = (SparkSession.builder
  .config("spark.sql.extensions", "io.indextables.extensions.IndexTablesSparkExtensions")
  .config("spark.indextables.cache.disk.path", "/data/indextables-cache")
  .getOrCreate())
```

There is no Maven or PyPI package to install: the IndexTables jar is [built from source](/start/install/) today. Start Spark with `--jars` and two files, the IndexTables jar and `arrow-c-data` 12.0.1 for Spark 3.5 or 19.0.0 for Spark 4.2.

On Spark 4.2, tables used **by name** need one more setting: `spark.sql.catalog.spark_catalog=io.indextables.spark.catalog.IndexTablesSessionCatalog`. If the session uses [Delta's or Iceberg's catalog](/guides/catalogs/delta-and-iceberg/) there, keep that one.

Pages often shorten a setting's name. In code, write it in full: `read.mode` is `spark.indextables.read.mode`. Without the prefix it is ignored, and nothing warns you.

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
SELECT id, message FROM t WHERE message indexquery 'timeout OR refused' AND level = 'ERROR';

SELECT level, count(*) FROM t WHERE message indexquery 'timeout' GROUP BY level;
```

### Get every row

```python
rows = (spark.read.format("indextables")
  .option("spark.indextables.read.mode", "exact")
  .load(root).where("level = 'ERROR'").collect())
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

- Commands return a `status` column: `success`, `no_action`, `dry_run` and so on. Test it, not the message.
- Read the result of a command with `collect()`, not `show()`, which [fails on some commands](/guides/operations/troubleshooting/#known-defects).
- `EXPLAIN` shows what the index answers, under `pushed` in the IndexTables scan. A `Filter` above the scan is work Spark does itself.
- After a change of settings, look in the driver's log for a warning about an unrecognized key. A misspelled key does not fail.
- `DESCRIBE INDEXTABLES ENVIRONMENT` lists versions and the settings in effect.

## Mistakes agents make

| Mistake | What happens | Instead |
|---|---|---|
| Searching a column that was not written as `text` | No rows and no error | Write it as `text`; use `TEXTSEARCH` to get an error when it is not |
| Treating `collect()` as complete | Fast mode may stop at a limit, with a warning in the driver's log only | Use exact mode |
| `df.cache()` and then `indexquery` | An error | Search first, then cache |
| `indexquery` in `SELECT` or `CASE`, or on a Delta table | An error | Put it in `WHERE`, on an IndexTables table |
| `spark.conf.set` for a cache setting | It is refused; the process has already started | Set it when the application starts |
| Setting `indexing.typemap.*` on a read | It does nothing | Set it on the first write |
| Overwriting a table without its `indexing.typemap.*` settings | The columns become whole values, and word searches find nothing | Give the settings with every full overwrite; appends can leave them out |
| Asking Spark for an older version of a table | It cannot, and [may not say so](/guides/operations/troubleshooting/#known-defects) | Tell the person that Spark reads the latest version only |
| `MERGE INTO`, `UPDATE`, `DELETE` on a standalone table | An error | [Replace whole partitions](/guides/tables/write/#change-or-delete-rows). For a Delta or Iceberg table with a companion, see [dual writes](/guides/companions/dual-write/#change-or-delete-rows) |
| Quoting a table name in a command: `MERGE SPLITS 'logs.events'` | An error: a quoted string is a location | `MERGE SPLITS logs.events` |
| `PURGE INDEXTABLES` | A parse error | `PURGE INDEXTABLE`, singular |
| Clauses in another order | A parse error | The order in the [SQL reference](/reference/sql-commands/) |
| Names from 0.5.x, such as `IndexTables4SparkExtensions` | They belong to the old version | The names on this page |

## Never do this without asking the person

- **Run `PURGE`, `TRUNCATE INDEXTABLES TIME TRAVEL` or `DROP INDEXTABLES PARTITIONS`** on a table you did not create. Run it with `DRY RUN` where there is one, and show the result.
- **Lower a retention, or set `purge.retentionCheckEnabled` to `false`.** Files that a running query or write needs can be deleted.
- **Repeat an append after an error that says the outcome is unknown.** Rows can be added twice. [Check first](/concepts/concurrency/#when-the-outcome-is-not-known).
- **Overwrite a table with rows read from the same table.** There are [rules that keep it from losing rows](/concepts/concurrency/#read-a-table-and-overwrite-it).
- **Delete or edit files under `_transaction_log/`**, or index files.
- **Put credentials in code, in a table property or in a location.**
- **Quote a speed-up or a default from memory.** This site publishes no speed figures; defaults are in the [configuration reference](/reference/configuration/).

## When something fails

Match on the exception class, not on the text. [Troubleshooting](/guides/operations/troubleshooting/) lists the messages, their causes and remedies, and which errors are safe to repeat.
