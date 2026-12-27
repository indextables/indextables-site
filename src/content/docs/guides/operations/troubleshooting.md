---
title: Troubleshooting
description: Error messages and surprising results, each with its cause and what to do. Also the exception classes, and what to include in a bug report.
sidebar: { order: 0 }
lid:
  reviewed: aa00f0b
  fingerprint: cde7ad43bc7b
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
| `IndexTablesNativeLoadException` | The native library does not match the machine, or cannot be unpacked | Check that the jar holds the library for this operating system and processor. The [release jars](/start/install/) without a platform in their name hold all four; one you built yourself holds one. If the temporary directory does not allow executables, set `native.extractionDir` to one that does |
| `The native library extraction directory …`, with `belongs to user id`, `others may write to it` or `is not a directory` | The folder into which IndexTables unpacks its library is not safe to use | Remove it, or set `native.extractionDir` to a folder that only you can write to, before the application starts |
| `NoClassDefFoundError: org/apache/arrow/c/…` | The Arrow C Data jar is missing | Add [both jars](/start/install/#start-spark-with-the-jars) |
| Another `NoClassDefFoundError`, for example for `TableWritePrivilege`, or a `NoSuchMethodError`; also under `could not be instantiated` | The jar was built for another Spark or Scala version, or this Spark version does not work yet, such as 3.5.0 to 3.5.2, 4.0 and 4.1 | Use the [jar for your Spark version](/reference/compatibility/#other-spark-versions), and a version that works |
| `the L2 disk cache is not configured`, or `/local_disk0 is not a writable directory` | Queries need a local disk cache, or your explicit choice to go without | Set `spark.indextables.cache.disk.path` to a writable local directory, or `spark.indextables.cache.disk.enabled=false`, when the application starts. In a running session it has no effect. See [caches](/guides/operations/caches-and-prewarm/) |
| `every slot (…) is held by another live process`, or `the L2 root … cannot be used: lock failed` | Another application or another user has this cache folder | Give this application its own `cache.disk.path` |
| `requires identifier-bearing session-catalog resolution`, or a query on a table name asks for `IndexTablesSessionCatalog` | Spark 4.2 needs the IndexTables session catalog for tables used by name | Set `spark.sql.catalog.spark_catalog=io.indextables.spark.catalog.IndexTablesSessionCatalog` when the session starts. See [tables by name](/guides/catalogs/tables-by-name/) |
| `is process-scoped`, `cannot change while the JVM runs`, or `… is in effect in this JVM` | The setting is fixed when the process starts | Set it in the application's Spark configuration and restart. The [configuration reference](/reference/configuration/) marks these settings *process-scoped* |

## Searching

| Message or symptom | Cause | Do this |
|---|---|---|
| A search returns nothing, but the word is in the column | The column holds whole values, so only the full value matches | Index the column as [`text`](/guides/tables/field-types/). To get an error instead of an empty result, search with `TEXTSEARCH` |
| `connect` does not find `connection` | Words are matched as they are; there is no stemming | Search for `connect*` |
| `word~1` finds only that text | There is no fuzzy search on a word. A warning says so | Search the spellings with `OR`, or a prefix `wor*` |
| `IndexQueryParseException` | The query breaks the [query syntax](/guides/query/indexquery/) | Escape special characters with `\`, or put the text in double quotes |
| An IndexQuery error ends in `names no field of the table` | The query names a column the table lacks. Text such as `error:timeout` reads as column `error` | Correct the name. For a literal colon, write `error\:timeout` or use quotes |
| `Cannot use TEXTSEARCH on field …: this field is not tokenized` | The column holds whole values | Use `FIELDMATCH`, or write the table again with the column as `text` |
| `The IndexQuery query must be a string literal` | The query is a column or an expression | Write it in quotes, or bind a [string parameter](/start/agents/#pass-search-text-as-a-parameter) |
| `Spark evaluated an IndexQuery` | The search did not reach the table: it was applied to cached data, to another kind of table, in the `SELECT` list or in a join condition | Put `indexquery` in a `WHERE` directly on the table, before `cache()`. In one `OR` with such a filter as `RLIKE`, write [two queries](/guides/query/indexquery/#where-indexquery-can-be-used) |
| `references non-existent field 'st.a'`, or `no value is indexed at … itself` | A field of a struct, an element of an array or a key of a map needs its path | `_indexall indexquery 'st.a:fox'`, or `'tags.tags:fox'` for an array `tags` |
| `cannot target partition column` | A partition column is not in the index | Filter it with `=` or `IN` |
| `_indexall query would search … fields` | The table has more text columns than an all-columns search may cover | Name the columns, or raise `indexquery.indexall.maxUnqualifiedFields` |

## Results and speed

| Message or symptom | Cause | Do this |
|---|---|---|
| Exactly 250 rows, or a warning about a limit | [Fast mode](/guides/query/read-modes/) was enabled for a query without a `LIMIT` | Check the reader option, table property and session setting. Use `exact` for every matching row |
| A join, subquery or set operation is refused during planning | An IndexTables read in the query uses fast mode | Use `exact` and add a `LIMIT` for a preview |
| An aggregate is refused | The index cannot compute it exactly, and the policy for aggregates is `refuse` | Read the reason in the message. Change the query, or set `spark.indextables.acceleration.policy.aggregation` to `warn`. See [aggregates](/guides/query/aggregates/#when-an-aggregate-cannot-be-pushed) |
| A query is slow | It reads many files, or Spark filters rows the index could have found | [Find out what is slow](/guides/operations/memory-and-tuning/#a-query-is-slow) |
| New rows do not appear, or old rows do | The DataFrame keeps the version it was loaded with; or Spark [cached the rows](/concepts/concurrency/#rows-that-spark-has-cached); or another program [replaced the table or shortened its history](/concepts/concurrency/#when-another-program-replaces-a-table) | Load the table again. Then `unpersist()` or `REFRESH TABLE`. Then `INVALIDATE INDEXTABLES TRANSACTION LOG CACHE FOR '<table>'` |
| `the base state … does not exist`, again and again | Another application shortened the table's history | Run the same `INVALIDATE` statement in this application |
| A companion lacks new rows, or still has deleted ones | It shows its source as of the last sync | [Sync it](/guides/companions/sync/). For a Delta source you can [include later changes](/guides/companions/unsynced-rows/) |
| A companion built with a `WHERE` lacks rows | Other partitions are not kept up to date | Repeat the condition in the query, or sync once with `WHERE ALL` |
| `VERSION AS OF`, `versionAsOf` or `timestampAsOf` fails | Spark cannot read an older version | [Copy the table](/guides/maintenance/undo/) before a change. The DataFusion adapter can [pin a version](/guides/datafusion/adapter/#a-provider-reads-one-version) |

## Writing

| Message or symptom | Cause | Do this |
|---|---|---|
| `IndexTablesConflictException` | Another job changed the same part of the table | Run the write again. See [concurrent reads and writes](/concepts/concurrency/) |
| `The commit outcome of version … is unknown` | The answer to the commit was lost | **Do not repeat the statement yet**, least of all an overwrite. [Look for the rows first](/concepts/concurrency/#when-the-outcome-is-not-known) |
| `The provided partitioning … not match` | The first write fixed the partition columns | Leave out `partitionBy`, or name the same columns in the same order |
| `ErrorIfExists` in the message | The write names no save mode | Add `.mode("append")` or `.mode("overwrite")` |
| `too many data columns`, or, on Spark 3.5, `Cannot find data for the output column` | The rows do not have the table's columns | Match the columns. To change them, use a full overwrite with `.option("overwriteSchema", "true")` |
| `the configured field signature … equals none of the table's established signatures` | The write sets another index type for a column than the first write did | Leave the indexing options out of later appends |
| `this commit was computed from the table as it was before` | The write reads the table it writes, and another job changed the table meanwhile | Run the statement again. See [read a table and overwrite it](/concepts/concurrency/#read-a-table-and-overwrite-it) |
| `changed after the write's query read it` | The table has another schema or version than the DataFrame you write from | Load the table again, then write |
| `requirement failed` from an `INSERT`, on Spark 4.2 | The statement also reads a temporary view made from a DataFrame of the same table | Name the view before the table, name the table itself, or define the view in SQL. See [Spark versions](/guides/catalogs/tables-by-name/#spark-versions) |
| Dynamic partition overwrite is refused | It is not supported | Use `replaceWhere` with the partitions you replace |
| `replaceWhere` rejects a column | Only partition columns can choose what to replace | Partition by that column, or overwrite the whole table |
| `the root holds files that are not this table's` | A new table needs an empty directory | Choose another location |
| `Cannot write to a companion-mode table` | A companion is changed by a sync | Run `BUILD INDEXTABLES COMPANION` again, or use a [dual write](/guides/companions/dual-write/) |
| `lies outside the range a datetime field holds` | The index holds dates from 1677-09-22 to 2262-04-11 | Correct the value, or store it as a string |
| `is longer than the 65530 bytes` | A whole-value string, or a string inside a struct, array, map or JSON column, is too long | Index the column as `text`, or shorten the string |
| `the table's existing splits index the column as text` | 0.5.x wrote the table | [Overwrite it once](/guides/migrate/from-0-5/#tables-that-need-one-overwrite) |
| A write that ran for more than an hour fails at its end and says that a version `has no version file` | `TRUNCATE INDEXTABLES TIME TRAVEL` ran meanwhile | Run the write again. Nothing of it is in the table |
| `No space left on device` | The disk for working files is full | Set `indexWriter.tempDirectoryPath` for writes and builds, `merge.tempDirectoryPath` for merges |
| `Unsupported type for column` | The type cannot be stored: interval, user-defined, or `void`, which is the type of `SELECT NULL AS c` | Cast the column, for example `CAST(NULL AS STRING)`, or drop it |
| `its doc mapping disagrees with the field catalog`, on a filter | Files of the table index the column in two ways | Overwrite the table once with its own rows and one set of `indexing.*` options. No row is lost |

## Companions

| Message or symptom | Cause | Do this |
|---|---|---|
| `the companion must be rebuilt` | A column of the source changed, or 0.5.x left out what this release needs | [Build a new one](/guides/companions/sync/#when-a-rebuild-is-needed) at a new location |
| A build fails and names a field of a struct in an Iceberg table | The field was renamed, or dropped and added again, and old files still hold it | [Rewrite the files](/guides/companions/iceberg/#fields-inside-a-struct), then build again |
| An `indexquery` or an aggregate on a field of a struct in a Delta table is refused | The table uses column mapping, and the field has another physical name | [Use an ordinary filter](/guides/companions/delta/#column-mapping) |
| `Companion tables do not index Variant columns` | | Use the `EXCLUDE COLUMNS` clause that the message names, for a new companion |
| A build or sync over Iceberg names files with `no field ids`, or says that a name `belonged to field id` | Files imported from another table lack Iceberg's field IDs | [Check the name mapping first](/guides/companions/iceberg/#files-without-iceberg-field-ids). Do not rewrite the files before that |
| `different identity partition columns` | The partitioning of the Iceberg table changed, and old files remain | [Rewrite the older files](/guides/companions/iceberg/#partitioning) |
| `the source file … is not a parquet file`, or `holds no data file` | Another file lies in the Parquet folder, or the folder is empty. The companion keeps its rows | Move the file out, or check the path |
| `differs from the companion's stored value` | The command gives another choice than the first build | Leave the clause out, or build a new companion |
| `it would add splits uploaded so long ago` | One commit of the sync took longer than about 11 hours | Run the sync again; it goes on where it stopped. Use a smaller `TARGET INPUT SIZE` or more executors |
| The statement of a dual write says that the companion `ended trailing` | The rows are in the source table, and not yet in the companion | Do not write them again. [Sync](/guides/companions/sync/) |
| `Cannot find catalog plugin class … org.apache.iceberg.spark.SparkCatalog`, on Spark 4.2 | Iceberg has no runtime for Spark 4.2 yet | [Use Spark 3.5](/guides/companions/dual-write/#what-you-can-do) for statements that name an Iceberg table |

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
| `the executor-level budget of … bytes is exhausted` | You set `native.memory.executorBudget`, and the caches filled it | Run `FLUSH INDEXTABLES SEARCHER CACHE`, then [leave the setting out or raise it](/guides/operations/memory-and-tuning/#a-task-runs-out-of-memory) |
| The cluster manager kills an executor or driver for using too much memory | Memory outside the Java heap needs room in the container | Raise `spark.executor.memoryOverhead` or `spark.driver.memoryOverhead` |

## Maintenance

| Message or symptom | Cause | Do this |
|---|---|---|
| `failed verification, so the log was kept` | A purge could not confirm the newest checkpoint. The table is complete, but files that old versions name can be gone | [What it means, and what to do](/guides/maintenance/purge/#when-a-purge-can-break-an-old-version) |
| `a write that may still be running keeps them` | A write runs, or ended without deleting its marker | Purge again after the time in the message. If it says so each time, check the writers' [delete permission](/guides/storage/security/#permissions-on-storage) |
| A purge does not return | It waits for writes of the same application | Run it in a pause of the writes |
| `cleanup skipped because storage time could not be established` | The storage service's clock is not known | See [when a purge deletes nothing](/guides/maintenance/purge/#when-a-purge-deletes-nothing) |
| `below the table's orphan floor`, or `below the 24-hour minimum` | The retention is shorter than the safe minimum | Choose a longer retention. Do not turn the check off while anything writes |
| A `WHERE` is refused | It takes partition columns only, with values of the column's own type and no functions | [Name the partitions](/guides/maintenance/overview/#conditions-on-partitions). The error says what to write |
| A parse error, although every clause is right | The clauses are in another order | Put them in the order of the [SQL reference](/reference/sql-commands/) |
| A column or table named like a keyword is refused | `merge`, `splits`, `where`, `target`, `size`, `precommit` and `flush` are reserved in these commands | Write the name in backquotes |

## Settings that seem to do nothing

These pages often shorten a setting's name. Always write it in full: `read.mode` is `spark.indextables.read.mode`. Without the prefix, a read or write option fails and the error names the key to use. A session setting without it causes only a warning. Only the [streaming read options](/guides/tables/streaming-source/), `replaceWhere` and `overwriteSchema` have no prefix.

A misspelled name after the prefix does not fail. The driver logs one warning, which names the closest known key. Look for it after you change a configuration. Names under `spark.indextables.storage.` are passed on as you write them, and a misspelled one gives no warning. A wrong *value*, in contrast, fails the operation and names the accepted values.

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

## Known defects and limits

What can give wrong, missing or old rows without an error is on the page of [known limits](/reference/known-limits/), with what to do about each.

## Not supported

These are refused today:

- reading an older version of a table from Spark (time travel);
- `UPDATE`, `DELETE` and `MERGE INTO`. See [change or delete rows](/guides/tables/write/#change-or-delete-rows);
- a streaming sink. Use [`foreachBatch`](/guides/tables/streaming-source/#write-a-stream-into-a-table);
- HDFS;
- ``SELECT … FROM indextables.`/path` ``. Load the path as a DataFrame, or [register the table by name](/guides/catalogs/tables-by-name/);
- relevance scores, highlighting and stemming.

Catalog statements that are refused are listed under [what is not supported in catalogs](/guides/catalogs/not-supported/).

## Report a problem

Report defects in the [issue tracker](https://github.com/indextables/indextables/issues). Security problems go through [private reporting](https://github.com/indextables/indextables/security), not a public issue.

Include:

1. The Spark and Scala versions, and the IndexTables release or the commit you built.
2. The statement or code, and what you expected.
3. The whole error with every `Caused by`. If you can repeat it, start the application with `spark.indextables.observability.errorBacktraces.enabled=true` first; this adds native frames.
4. The output of `EXPLAIN` for a query, and of `DESCRIBE INDEXTABLES ENVIRONMENT`. Values of secret settings are replaced before they are printed, but bucket names and paths are not. Read it before you post it.
5. For a slow query, its [trace](/guides/operations/profiling/). Traces leave out search text and literals unless you ask for them.
