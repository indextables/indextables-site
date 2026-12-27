---
title: Known limits
description: What can give wrong, missing, doubled or old rows without an error in 0.7.0-alpha.1, what can lose data, and what is refused, each with what to do.
sidebar: { order: 2 }
lid:
  reviewed: aa00f0b
  fingerprint: eaefdd55a548
  class: derived
  cites: [SPARK-RD-LIM, SPARK-RD-AGG, CORE-AGG-CAP, SPARK-SYNC-WM, SPARK-SYNC-CMT, SPARK-MNT-DROP, SPARK-MNT-PRG, CORE-TF-CMT, SPARK-DW-ENT, SPARK-STR-CHG, CORE-FM-TOK, SPARK-RD-IQ, SPARK-CAT-DDL]
engine: [spark, datafusion]
---

IndexTables `0.7.0-alpha.1` is an alpha. Use it with data that you can create again, and expect settings and messages to change. This page names the limits that matter most, with what to do about each. The [product's alpha notes](https://github.com/indextables/indextables/blob/v0.7.0-alpha.1/docs/alpha.md#known-limits) have the full list.

## Wrong, missing or old rows without an error

### In any table

| What happens | When | What to do |
|---|---|---|
| Up to 250 rows come back | The Spark query uses opt-in fast mode and has no `LIMIT` | Use exact mode for every matching row. Add a [`LIMIT`](/guides/query/read-modes/) to explore |
| A word search finds nothing although the word is there | The column is indexed as whole values, the default for strings | Index the column [as `text`](/guides/tables/field-types/) |
| A word search misses a long word in a `text` column | The word is at or above the token length limit, 255 bytes by default | Set a higher [token length limit](/guides/tables/field-types/#very-long-words) when you first write the column. For a column with a recorded limit, write to a new table |
| `word~1` finds only that text | There is no fuzzy search on one word | Search the spellings with `OR`, or a prefix `wor*` |
| A search in a join loses rows | The session lacks the IndexTables extension, or a DataFusion program did not call `register_index_query_functions` last | [Set the extension](/start/install/#start-spark-with-the-jars), or make that call last |
| An empty answer from cached rows, on Spark 3.5 | Another thread wrote to the table or refreshed it at that moment | Do not write while other threads read the [cached rows](/concepts/concurrency/#rows-that-spark-has-cached) |
| Old rows | Spark cached them, and another application changed the table | `REFRESH TABLE` or `unpersist()`. See [cached rows](/concepts/concurrency/#rows-that-spark-has-cached) |
| Rows of the old table for up to an hour, or a mix | Another program deleted the table and created it again at the same place | Overwrite instead, or run [`INVALIDATE …`](/concepts/concurrency/#when-another-program-replaces-a-table) |
| A search for a range of numbers finds others, or misses `-0.0` | The numbers are inside JSON, a struct or a map, and a bound is 0 or beyond the range of `BIGINT` | [Use a SQL filter](/guides/query/indexquery/#things-that-surprise-people) |
| A user sees rows or columns that the source hides | Row filters and column masks of the source do not carry over to a companion or a copy | [Restrict access to its folder](/guides/storage/security/) |
| `try_sum` of a `BIGINT` column gives a wrong number instead of `NULL` | The sum is too large for `BIGINT` | [Let Spark compute it](/guides/query/aggregates/#where-a-result-can-differ) |
| `avg` of a `BIGINT` column is far off | The sum is too large for `BIGINT`, in a companion with more than 100,000 index files, after a column took the name another one had | Run [`INVALIDATE …`](/concepts/concurrency/#when-another-program-replaces-a-table) for the companion |
| `count(DISTINCT <constant>)` is not 1 | Always | Write `if(count(*) > 0, 1, 0)` |
| `=` misses a very long value, and `GROUP BY` puts two of them together | Values of more than about 65,500 bytes, in `BINARY` columns and some other places | [Compare a hash](/guides/query/aggregates/#where-a-result-can-differ) |

### In a companion

| What happens | When | What to do |
|---|---|---|
| New rows are missing, and deleted ones are still there | The source changed since the last sync | [Sync](/guides/companions/sync/), or for a Delta source [read the later changes too](/guides/companions/unsynced-rows/) |
| Rows are missing, or some come twice | While the first build runs, and while a very large sync runs or after it failed | Do not query the companion until the command has ended. [What readers see meanwhile](/guides/companions/sync/#what-readers-see-meanwhile) |
| Old rows, or none, for some partitions | It was built or synced with a `WHERE`, and the query reaches other partitions | Put the same condition into the query, or sync once with `WHERE ALL` |
| Partitions that you dropped are back | The next sync indexes them again, because the source has them | Delete the rows in the source |
| Wrong rows | A Parquet file of the source was replaced by one of the same name and size | Never change source files in place. Build a new companion at a new location |
| Other rows than in the folder, for a `CHAR`, `VARCHAR` or collated column, or none for `IS NULL` | An older version built the companion over a Parquet folder | Sync it once, then [compare](/guides/companions/parquet/#after-an-update-from-an-older-version) |
| Other rows than before, for such a column | The files of the folder state different types, and the first one was deleted | Keep one type for a column in all files, or [declare it](/guides/companions/parquet/#columns-with-char-varchar-or-a-collation) |
| Fewer rows than in the source for `IS NOT NULL` or `=` on a `text` or `json` column, or values of another field of a struct | A build from before this release made the companion | Build it again at a new location |
| Times are shifted | An Iceberg column of time without a time zone is read as UTC | Set the session's time zone to UTC |

The alpha notes report that a general wildcard `LIKE` filter took about 7–8% longer on a Delta companion than on plain Delta. The test used 30 million rows on MinIO, with 95% of the rows synced and reads of unsynced rows enabled. A more selective filter can reduce the rows the pattern has to check.

### In a stream

| What happens | When | What to do |
|---|---|---|
| A batch is stored twice | A `foreachBatch` function repeats it. `txnAppId` and `txnVersion` have no effect | [Write each batch over its own partition](/guides/tables/streaming-source/#write-a-stream-into-a-table) |
| Rows are left out | `skipChangeCommits=true` skips a commit with the rows it added | Stream from tables that are only appended to |

## What can lose data

| What happens | When | What to do |
|---|---|---|
| A write reports success and its rows are gone, or files of the new table are deleted | A table's folder was deleted and created again while something ran on it | [Overwrite the table instead](/concepts/concurrency/#delete-a-table-and-create-it-again) |
| An overwrite removes rows outside `replaceWhere` | `DataFrameWriter.insertInto` drops the option; in `CREATE TABLE AS SELECT` and `REPLACE TABLE AS SELECT` it is only a stored property | [Use `save(path)`, or `INSERT OVERWRITE … PARTITION`](/guides/tables/write/#overwrite) |
| A table of another format is gone although `saveAsTable` failed | On Spark 4.2, Spark can drop the old table before it calls IndexTables | Write to a new table name, then replace the old one |
| `DROP DATABASE` deletes an index | Its files lie in the database's folder, also when you dropped the table before | [Look into the folder first](/guides/catalogs/tables-by-name/#drop-a-table-or-a-database) |
| Rows of other jobs disappear | You repeated an overwrite after an error that said the outcome is unknown, or overwrote a table from rows cached earlier | [Look before you repeat](/concepts/concurrency/#when-the-outcome-is-not-known). Call `unpersist()` before the write |
| A purge deletes files that an old version still names | It cannot confirm the newest checkpoint. The table itself stays complete | Read `metrics.message`, and [copy the table](/guides/maintenance/undo/#copy-a-table) if you may need an old version |
| `month < '5'` drops 10, 11 and 12 | The partition column is text, and text is compared as text | [Name the partitions](/guides/maintenance/overview/#conditions-on-partitions) |
| Commits to a Delta table are lost | Delta writes the table while a [dual write](/guides/companions/dual-write/#delta-requirements) runs with `allowSingleDriverLogStore=true` | Run them one after the other |
| Rows are doubled or lost beside IndexTables 0.5.x | Both versions write the same table | Keep to [the rules](/guides/migrate/from-0-5/#running-both-versions-against-the-same-tables) |

## What is refused

| What | Instead |
|---|---|
| A join, subquery or set operation is refused during planning when an IndexTables read uses fast mode | Keep the default exact mode and add a [`LIMIT`](/guides/query/read-modes/) for exploration |
| `count(DISTINCT …)`, `sum(a * 2)`, `sum` of a decimal and other aggregates that the index cannot compute | Set `spark.indextables.acceleration.policy.aggregation` to `fallback`. Spark then computes it from the rows |
| `UPDATE`, `DELETE` and `MERGE INTO` on a standalone table | [Replace whole partitions](/guides/tables/write/#change-or-delete-rows), or keep the data in Delta or Iceberg with a companion |
| Reading an older version of a table from Spark | [Copy the table](/guides/maintenance/undo/) before a change that you may want to take back |
| Writes to Azure, Google Cloud and HDFS | Write to S3 or to a local folder |
| Writing from Polars or Python without Spark | Write with Spark. The [Polars package](/guides/polars/read-tables/) reads tables and computes aggregates |
| A purge on a local folder deletes nothing | [Why, and what other stores need](/guides/maintenance/purge/#when-a-purge-deletes-nothing) |
| Companions of Iceberg tables that 0.5.x built | [Build them again](/guides/migrate/from-0-5/#companions) |
| Spark 3.5.0 to 3.5.2, 4.0 and 4.1. The error is often a missing class or method | Use [a version that works](/reference/compatibility/#other-spark-versions). Databricks has not been tested |
| On Spark 4.2, statements that name an Iceberg table | Use Spark 3.5 for them, until Iceberg publishes a runtime for Spark 4.2 |

Something else fails? Look for the message in [troubleshooting](/guides/operations/troubleshooting/).
