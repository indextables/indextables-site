---
title: Troubleshooting
description: Error messages and surprising results, each with its cause and what to do. Also the exception classes, and what to include in a bug report.
sidebar: { order: 0 }
lid:
  reviewed: 03d51a0
  fingerprint: 29a253e64344
  class: derived
  cites: [SPARK-NB-ERR, SPARK-NB-LOAD, SPARK-CFG-CORE-610, SPARK-CFG-CORE-611, SPARK-CFG-CORE-612, SPARK-CFG-CORE-613, SPARK-CFG-KEY, SPARK-CFG-SRC, SPARK-RD-IQ, SPARK-RD-ACC, SPARK-RD-MODE, SPARK-WR-VAL, SPARK-WR-MODE, SPARK-MNT-GEN, SPARK-MNT-PRG, SPARK-OPS-RES, CORE-STO-ERR, CORE-STO-OP, SPARK-MEM-ERR, SPARK-CFG-CRED]
engine: [spark]
---

Find the message or the symptom, then the remedy. Errors name the table, column or setting they are about, and most name the way out. In a long Spark stack trace, read the last `Caused by`.

## Starting a session

| Message or symptom | Cause | Do this |
|---|---|---|
| Spark reports a syntax error at `indexquery`, `MERGE SPLITS` or another IndexTables statement | The session extension is not loaded | Set `spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions` before the session starts. With other extensions, separate the names with commas |
| `Failed to find data source: indextables` | The jar is not on the driver's classpath | Add the [IndexTables jar](/start/install/) with `--jars` or in the cluster's configuration |
| `IndexTablesNativeLoadException` | The native library does not match the machine, or cannot be unpacked | Check that the jar was built for this operating system and processor. If the temporary directory does not allow executables, set `native.extractionDir` to one that does |
| `NoClassDefFoundError` or `NoSuchMethodError` | The jar was built for another Spark or Scala version | Use the [artifact for your Spark version](/reference/compatibility/) |
| `The L2 disk cache is not configured on the executors` | Queries need a local disk cache, or your explicit choice to go without | Set `spark.indextables.cache.disk.path` to a writable local directory, or `spark.indextables.cache.disk.enabled=false`, when the application starts. See [caches](/guides/operations/caches-and-prewarm/) |
| A setting changed in a running session fails, naming the value in effect | The setting is fixed when the process starts | Set it in the application's Spark configuration and restart. The [configuration reference](/reference/configuration/) marks these settings *process-scoped* |

## Searching

| Message or symptom | Cause | Do this |
|---|---|---|
| A search returns nothing, but the word is in the column | The column holds whole values, so only the full value matches | Index the column as [`text`](/guides/tables/field-types/). To get an error instead of an empty result, search with `TEXTSEARCH` |
| `connect` does not find `connection` | Words are matched as they are; there is no stemming | Search for `connect*` |
| `IndexQueryParseException` | The query breaks the [query syntax](/guides/query/indexquery/) | Escape special characters with `\`, or put the text in double quotes |
| `IndexQuery references non-existent field` | The query names a column the table lacks. Text such as `error:timeout` reads as column `error` | Correct the name. For a literal colon, write `error\:timeout` or use quotes |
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
| `option("versionAsOf", …)` changes nothing | Spark reads always use the latest version | See [what is not supported](#not-supported) |

## Writing

| Message or symptom | Cause | Do this |
|---|---|---|
| `IndexTablesConflictException` | Another job changed the same part of the table | Run the write again. See [concurrent reads and writes](/concepts/concurrency/) |
| `The commit outcome of version … is unknown` | The answer to the commit was lost | [Check the log](/concepts/concurrency/#when-the-outcome-is-not-known) before you repeat an append |
| Partition columns differ from the table's | The first write fixed them | Leave out `partitionBy`, or name the same columns in the same order |
| A full overwrite is rejected because the schema changes | A changed schema needs your consent | Add `.option("overwriteSchema", "true")` |
| Dynamic partition overwrite is refused | It is not supported | Use `replaceWhere` with the partitions you replace |
| `replaceWhere` rejects a column | Only partition columns can choose what to replace | Partition by that column, or overwrite the whole table |
| `contains foreign files that are not this table` | A new table needs an empty directory | Choose another location |
| `Cannot write to a companion-mode table` | A companion is changed by a sync | Run `BUILD INDEXTABLES COMPANION` again, or use a [dual write](/guides/companions/dual-write/) |
| An error names a column's type | The type cannot be stored: null, interval or user-defined | Cast the column, or drop it |

## Storage

| Message or symptom | Cause | Do this |
|---|---|---|
| Permission denied | The credentials cannot do what the operation needs | Compare with [the permissions each operation needs](/guides/storage/security/#permissions-on-storage) |
| Table not found | The location holds no transaction log, or the path has a typing mistake | List the location. A table has a `_transaction_log/` directory directly under it |
| A quoted table in a command is an invalid location | A quoted string must be an absolute path or a URI | Write `'s3://bucket/path'`, or a table name without quotes |
| The service does not honor conditional writes | Commits need put-if-absent, and this store lacks it | Use a [store that has it](/guides/storage/s3/#s3-compatible-stores). There is no safe way around it |
| A write to Azure or GCS is refused | Writes there are not enabled yet | Write to S3-compatible storage or local disk |
| A file listed by the table does not exist | Something outside IndexTables deleted it, or a query outlived the purge retention | Repeat the query. If it still fails, see [repair](/guides/maintenance/overview/#repair) |

## Memory

| Message or symptom | Cause | Do this |
|---|---|---|
| `Native memory reservation denied for category …` | A task asked for more memory than Spark could give it | [Give tasks more memory](/guides/operations/memory-and-tuning/#a-task-runs-out-of-memory) |
| The cluster manager kills an executor or driver for using too much memory | Memory outside the Java heap needs room in the container | Raise `spark.executor.memoryOverhead` or `spark.driver.memoryOverhead` |

## Maintenance

| Message or symptom | Cause | Do this |
|---|---|---|
| `cleanup skipped because storage time could not be established` | The storage service's clock is not known | See [when a purge deletes nothing](/guides/maintenance/purge/#when-a-purge-deletes-nothing) |
| A purge rejects its retention | It is shorter than the safe minimum | Choose a longer retention. Do not turn the check off while anything writes |
| A predicate is refused | `WHERE` in a command takes partition columns only, and must name one | Filter on a partition column |
| A parse error, although every clause is right | The clauses are in another order | Put them in the order of the [SQL reference](/reference/sql-commands/) |
| A column or table named like a keyword is refused | `merge`, `splits`, `where`, `target`, `size`, `precommit` and `flush` are reserved in these commands | Write the name in backquotes |

## Settings that seem to do nothing

A misspelled `spark.indextables.` setting does not fail. The driver logs one warning that names it as unrecognized. Settings from 0.5.x that no longer do anything are logged in the same way. Look for these warnings after you change a configuration. A wrong *value*, in contrast, fails the operation and names the accepted values.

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

From Python these arrive as `Py4JJavaError`. Its `java_exception` holds the original, whose `getClass().getName()` gives the class.

## Not supported

These are refused, or have no effect today:

- reading an older version of a table from Spark (time travel). The DataFusion adapter can [pin a version](/start/datafusion/) when it opens a table;
- `UPDATE`, `DELETE` and `MERGE INTO`. Replace whole partitions with `replaceWhere`, or remove them with `DROP INDEXTABLES PARTITIONS`;
- a streaming sink. Use `foreachBatch`;
- HDFS;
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
