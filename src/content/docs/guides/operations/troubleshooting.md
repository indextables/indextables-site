---
title: Troubleshooting
description: Error messages and surprising results, each with its cause and what to do. Also the exception classes, and what to include in a bug report.
sidebar: { order: 0 }
lid:
  reviewed: 0b30cc4
  fingerprint: 93749be61d65
  class: derived
  cites: [SPARK-NB-ERR, SPARK-NB-LOAD, SPARK-CFG-CORE-610, SPARK-CFG-CORE-611, SPARK-CFG-CORE-612, SPARK-CFG-CORE-613, SPARK-CFG-KEY, SPARK-CFG-SRC, SPARK-RD-IQ, SPARK-RD-ACC, SPARK-RD-MODE, SPARK-WR-VAL, SPARK-WR-MODE, SPARK-MNT-GEN, SPARK-MNT-PRG, SPARK-OPS-RES, CORE-STO-ERR, CORE-STO-OP, SPARK-MEM-ERR, SPARK-CFG-CRED, CORE-SRCH-CMP, CORE-DW-TGT]
engine: [spark]
---

Find the message or the symptom, then the remedy. Errors name the table, column or setting they are about, and most name the way out. In a long Spark stack trace, read the last `Caused by`.

## Starting a session

| Message or symptom | Cause | Do this |
|---|---|---|
| Spark reports a syntax error at `indexquery`, the search text, `MERGE SPLITS` or another IndexTables statement, or a table `INDEXTABLES` that cannot be found | The session extension is not loaded | Set `spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions` before the session starts. With other extensions, separate the names with commas |
| `Failed to find the data source: indextables` | The jar is not on the driver's classpath | Add the [IndexTables jar](/start/install/) with `--jars` or in the cluster's configuration |
| `IndexTablesNativeLoadException` | The native library does not match the machine, or cannot be unpacked | Check that the jar was built for this operating system and processor. If the temporary directory does not allow executables, set `native.extractionDir` to one that does |
| `NoClassDefFoundError: org/apache/arrow/c/…` | The Arrow C Data jar is missing | Add [both jars](/start/install/#start-spark-with-the-jars) |
| Another `NoClassDefFoundError`, also under `could not be instantiated` | The jar was built for another Spark or Scala version | Use the [artifact for your Spark version](/reference/compatibility/) |
| `the L2 disk cache is not configured` | Queries need a local disk cache, or your explicit choice to go without | Set `spark.indextables.cache.disk.path` to a writable local directory, or `spark.indextables.cache.disk.enabled=false`, when the application starts. See [caches](/guides/operations/caches-and-prewarm/) |
| `requires identifier-bearing session-catalog resolution` | Spark 4.2 needs the IndexTables session catalog for tables used by name | Set `spark.sql.catalog.spark_catalog=io.indextables.spark.catalog.IndexTablesSessionCatalog` when the session starts. See [tables by name](/guides/catalogs/tables-by-name/) |
| `is process-scoped`, `cannot change while the JVM runs`, or `… is in effect in this JVM` | The setting is fixed when the process starts | Set it in the application's Spark configuration and restart. The [configuration reference](/reference/configuration/) marks these settings *process-scoped* |

## Searching

| Message or symptom | Cause | Do this |
|---|---|---|
| A search returns nothing, but the word is in the column | The column holds whole values, so only the full value matches | Index the column as [`text`](/guides/tables/field-types/). To get an error instead of an empty result, search with `TEXTSEARCH` |
| `connect` does not find `connection` | Words are matched as they are; there is no stemming | Search for `connect*` |
| `IndexQueryParseException` | The query breaks the [query syntax](/guides/query/indexquery/) | Escape special characters with `\`, or put the text in double quotes |
| An IndexQuery error ends in `names no field of the table` | The query names a column the table lacks. Text such as `error:timeout` reads as column `error` | Correct the name. For a literal colon, write `error\:timeout` or use quotes |
| `Cannot use TEXTSEARCH on field …: this field is not tokenized` | The column holds whole values | Use `FIELDMATCH`, or write the table again with the column as `text` |
| `The IndexQuery query must be a string literal` | The query is a column or an expression | Write it in quotes, or bind a [string parameter](/start/agents/#pass-search-text-as-a-parameter) |
| `Spark evaluated an IndexQuery` | The search did not reach the table: it was applied to cached data, to another kind of table, in the `SELECT` list or in a join condition | Put `indexquery` in a `WHERE` directly on the table, before `cache()` |
| `_indexall query would search … fields` | The table has more text columns than an all-columns search may cover | Name the columns, or raise `indexquery.indexall.maxUnqualifiedFields` |

## Results and speed

| Message or symptom | Cause | Do this |
|---|---|---|
| Fewer rows than expected, with a warning about a limit | [Fast mode](/guides/query/read-modes/) limits rows returned to a client | Set `spark.indextables.read.mode` to `exact` |
| An aggregate is refused | The index cannot compute it exactly, and the policy for aggregates is `refuse` | Read the reason in the message. Change the query, or set `spark.indextables.acceleration.policy.aggregation` to `warn`. See [aggregates](/guides/query/aggregates/#when-an-aggregate-cannot-be-pushed) |
| A query is slow | It reads many files, or Spark filters rows the index could have found | [Find out what is slow](/guides/operations/memory-and-tuning/#a-query-is-slow) |
| New rows do not appear | The DataFrame keeps the version it was loaded with, or the read may use a recent version | Load the table again. If `transaction.cache.ttl.ms` is above zero, wait that long or run `INVALIDATE INDEXTABLES TRANSACTION LOG CACHE` |
| A companion lacks new rows | It shows its source as of the last sync | [Sync it](/guides/companions/sync/) |
| `option("versionAsOf", …)` or `timestampAsOf` changes nothing | There is no time travel in Spark | See [known defects](#known-defects) |

## Writing

| Message or symptom | Cause | Do this |
|---|---|---|
| `IndexTablesConflictException` | Another job changed the same part of the table | Run the write again. See [concurrent reads and writes](/concepts/concurrency/) |
| `The commit outcome of version … is unknown` | The answer to the commit was lost | [Check the log](/concepts/concurrency/#when-the-outcome-is-not-known) before you repeat an append |
| `The provided partitioning … not match` | The first write fixed the partition columns | Leave out `partitionBy`, or name the same columns in the same order |
| `ErrorIfExists` in the message | The write names no save mode | Add `.mode("append")` or `.mode("overwrite")` |
| `too many data columns`, or, on Spark 3.5, `Cannot find data for the output column` | The rows do not have the table's columns | Match the columns. To change them, use a full overwrite with `.option("overwriteSchema", "true")` |
| `the configured field signature … equals none of the table's established signatures` | The write sets another index type for a column than the first write did | Leave the indexing options out of later appends |
| `this commit was computed from the table as it was before` | The write reads the table it writes, and another job changed the table meanwhile | Run the statement again. See [read a table and overwrite it](/concepts/concurrency/#read-a-table-and-overwrite-it) |
| `changed after the write's query read it` | The table has another schema or version than the DataFrame you write from | Load the table again, then write |
| `requirement failed` from an `INSERT`, on Spark 4.2 | The statement also reads a temporary view made from a DataFrame of the same table | Name the table itself, or define the view in SQL. See [Spark versions](/guides/catalogs/tables-by-name/#spark-versions) |
| Dynamic partition overwrite is refused | It is not supported | Use `replaceWhere` with the partitions you replace |
| `replaceWhere` rejects a column | Only partition columns can choose what to replace | Partition by that column, or overwrite the whole table |
| `the root holds files that are not this table's` | A new table needs an empty directory | Choose another location |
| `Cannot write to a companion-mode table` | A companion is changed by a sync | Run `BUILD INDEXTABLES COMPANION` again, or use a [dual write](/guides/companions/dual-write/) |
| `Unsupported type for column` | The type cannot be stored: null, interval or user-defined | Cast the column, or drop it |

## Storage

| Message or symptom | Cause | Do this |
|---|---|---|
| `permission-denied`, or `lacked the necessary privileges` | The credentials cannot do what the operation needs | Compare with [the permissions each operation needs](/guides/storage/security/#permissions-on-storage) |
| `No transaction log found`, or `holds no IndexTables table` | The location is not a table, or the path has a typing mistake | List the location. A table has a `_transaction_log/` directory directly under it |
| `Invalid location` for a table in a command | A quoted string must be an absolute path or a URI | Write `'s3://bucket/path'`, or a table name without quotes |
| `put-if-absent … is unavailable` | Commits need put-if-absent, and this store lacks it | Use a [store that has it](/guides/storage/s3/#s3-compatible-stores). There is no safe way around it |
| `writes to the azure backend are not yet enabled`, or the same for `gcs` | Only reads work there today | Write to S3-compatible storage or local disk |
| `split … does not exist` | Something outside IndexTables deleted it, or a query outlived the purge retention | Repeat the query. If it still fails, see [repair](/guides/maintenance/overview/#repair) |

## Memory

| Message or symptom | Cause | Do this |
|---|---|---|
| `the memory reservation of category … was denied` | A task asked for more memory than Spark could give it. A result that is open and not read also holds memory | [Give tasks more memory](/guides/operations/memory-and-tuning/#a-task-runs-out-of-memory) |
| The cluster manager kills an executor or driver for using too much memory | Memory outside the Java heap needs room in the container | Raise `spark.executor.memoryOverhead` or `spark.driver.memoryOverhead` |

## Maintenance

| Message or symptom | Cause | Do this |
|---|---|---|
| `cleanup skipped because storage time could not be established` | The storage service's clock is not known | See [when a purge deletes nothing](/guides/maintenance/purge/#when-a-purge-deletes-nothing) |
| `below the table's orphan floor`, or `below the 24-hour minimum` | The retention is shorter than the safe minimum | Choose a longer retention. Do not turn the check off while anything writes |
| `Couldn't find …`, or `INTERNAL_ERROR_ATTRIBUTE_NOT_FOUND`, from `show()` on a command | A defect in this version | Read the result with `collect()`. See [known defects](#known-defects) |
| A predicate is refused | `WHERE` in a command takes partition columns only, and must name one | Filter on a partition column |
| A parse error, although every clause is right | The clauses are in another order | Put them in the order of the [SQL reference](/reference/sql-commands/) |
| A column or table named like a keyword is refused | `merge`, `splits`, `where`, `target`, `size`, `precommit` and `flush` are reserved in these commands | Write the name in backquotes |

## Settings that seem to do nothing

These pages often shorten a setting's name. Always write it in full: `read.mode` is `spark.indextables.read.mode`. Without the prefix it is ignored, and nothing warns you. Only the [streaming read options](/guides/tables/streaming-source/), `replaceWhere` and `overwriteSchema` have no prefix.

A misspelled name after the prefix does not fail either. The driver logs one warning: `Configuration key … is unrecognized and is ignored`. Look for it after you change a configuration. A wrong *value*, in contrast, fails the operation and names the accepted values.

Write settings such as `indexing.typemap.*` have no effect on a read.

## Exception classes

All are in `io.indextables.spark.exceptions` and are unchecked. Catch the class. Do not parse the message.

| Class | Meaning | Repeat the operation? |
|---|---|---|
| `IndexTablesConflictException` | Another commit won | Yes |
| `IndexTablesStorageException` | Storage failed; `storageKind()` says how | If the cause has passed |
| `IndexTablesResourceException` | Memory was refused; `category()`, `requestedBytes()` and `grantedBytes()` say what | After giving more memory |
| `IndexTablesInvalidRequestException` | The request itself is wrong | No |
| `IndexQueryParseException` | The search text does not parse | No |
| `IndexTablesUnsupportedException` | The operation is not supported | No |
| `IndexTablesFormatException` | A file of the table cannot be read | No |
| `IndexTablesCancelledException` | The query was cancelled | As you like |
| `IndexTablesInternalException`, `IndexTablesNativePanicException` | A defect in IndexTables | [Report it](#report-a-problem) |

A wrong setting raises `IndexTablesConfigException`, in `io.indextables.spark.config`.

An error raised in a task, or by one step of a command, arrives inside another, such as `SparkException` or `MergeSplitsException`. Follow `getCause()` to the class above. In Python, the exception's `java_exception` holds the Java one.

## Known defects

These are faults in the current version. Each has a way around it.

**An old version of a table is not refused.** Spark cannot read an older version. When a table is loaded by path, the options `versionAsOf` and `timestampAsOf` are ignored: the latest rows come back, with no error. Leave these options out. The DataFusion adapter can [pin a version](/guides/datafusion/adapter/#a-provider-reads-one-version).

**`show()` fails on some commands.** So do `select()` and `limit()`. It happens on the cache, prewarm, inspection and profiling commands: those that start with `DESCRIBE`, `SHOW`, `EXPORT`, `PROFILE`, `PREWARM`, `WAIT`, `FLUSH` or `INVALIDATE`, and the profiler switches. Only `DESCRIBE INDEXTABLES MERGE JOBS`, `MERGE SPLITS`, `PURGE`, `CHECKPOINT` and `BUILD INDEXTABLES COMPANION` are not affected. The error is `Couldn't find …` on Spark 3.5 and `INTERNAL_ERROR_ATTRIBUTE_NOT_FOUND` on Spark 4.2. Read the result with `collect()`. The `spark-sql` program prints these results correctly.

**Renamed nested fields can return wrong values.** This concerns a field *inside* a struct column of a companion, not a top-level column.

- **Iceberg.** After such a field is renamed, or dropped and added again, older data files still hold the former field. A companion finds the fields of a struct by name, so it can return the value of another field, with no error.
- **Delta with column mapping.** The index holds nested fields under their physical names. A filter on a renamed one can miss rows, and an `indexquery` on it can find nothing. A later sync can stop with an error that the column changed type.

If a source has such a field, rewrite its data files under the current schema (for Iceberg, `rewrite_data_files` with `rewrite-all`) and then [rebuild](/guides/companions/sync/#when-a-rebuild-is-needed) the companion. For Delta with column mapping a rewrite does not help: leave the struct out of the index with `EXCLUDE COLUMNS`, or query that field on the source table.

**A table that is deleted and created again at the same location** is not safe while a write or a maintenance command runs on it. See [delete a table and create it again](/concepts/concurrency/#delete-a-table-and-create-it-again).

## Not supported

These are refused, or have no effect today:

- reading an older version of a table from Spark (time travel);
- `UPDATE`, `DELETE` and `MERGE INTO`. See [change or delete rows](/guides/tables/write/#change-or-delete-rows);
- a streaming sink. Use `foreachBatch`;
- HDFS;
- ``SELECT … FROM indextables.`/path` ``. Load the path as a DataFrame, or [register the table by name](/guides/catalogs/tables-by-name/);
- relevance scores, highlighting and stemming.

Catalog statements that are refused are listed under [what is not supported in catalogs](/guides/catalogs/not-supported/).

## Report a problem

Report defects in the [issue tracker](https://github.com/indextables/indextables/issues). Security problems go through [private reporting](https://github.com/indextables/indextables/security), not a public issue.

Include:

1. The Spark and Scala versions, and the IndexTables commit you built.
2. The statement or code, and what you expected.
3. The whole error with every `Caused by`. If you can repeat it, start the application with `spark.indextables.observability.errorBacktraces.enabled=true` first; this adds native frames.
4. The output of `EXPLAIN` for a query, and of `DESCRIBE INDEXTABLES ENVIRONMENT`. Values of secret settings are replaced before they are printed, but bucket names and paths are not. Read it before you post it.
5. For a slow query, its [trace](/guides/operations/profiling/). Traces leave out search text and literals unless you ask for them.
