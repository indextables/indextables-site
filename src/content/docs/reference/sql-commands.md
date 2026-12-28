---
title: SQL commands
description: "Look up IndexTables SQL syntax for search, maintenance, companion tables, caching, inspection and profiling."
sidebar: { order: 1 }
lid:
  reviewed: aa00f0b
  fingerprint: dadd1d3941d8
  class: derived
  cites: [SPARK-OPS-GRAM, SPARK-OPS-LEG, SPARK-OPS-RES, SPARK-MNT-GEN, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-MNT-DROP, SPARK-MNT-CKPT, SPARK-MNT-REP, SPARK-SYNC-CMD, SPARK-OPS-PRE, SPARK-OPS-PJOB, SPARK-OPS-FLUSH, SPARK-OPS-INV, SPARK-OPS-ROOT, SPARK-OPS-PROF, SPARK-OPS-TRACE, SPARK-OPS-CPU, SPARK-RD-IQ, SPARK-RD-BKT, SPARK-OPS-LINK, SPARK-OPS-CAT, SPARK-CFG-CORE-610, SPARK-SYNC-STRM, SPARK-SYNC-VAL-3501, SPARK-SYNC-DIFF-3501, SPARK-SYNC-RNM, DF-AD-FAC, DF-AD-IQ]
engine: [spark]
---

These commands are added to Spark SQL by the session extension `io.indextables.extensions.IndexTablesSparkExtensions`.

## Conventions

- Keywords are case-insensitive. Trailing semicolons are allowed.
- `<table>` is a quoted location (`'s3://bucket/path'`, an absolute path or URI) or an unquoted catalog name (`db.table`). A quoted string is never treated as a name.
- In an unquoted name, write the words `MERGE`, `SPLITS`, `WHERE`, `TARGET`, `SIZE`, `PRECOMMIT` and `FLUSH` in backquotes.
- `<size>` is a number of bytes, or a number followed by `M` or `G`. It can be quoted.
- `WHERE` takes a [condition on partition columns](/guides/maintenance/overview/#conditions-on-partitions), with values of the column's own type and no functions. `BUILD` also takes `LIKE 'abc%'`. `PREWARM` is less strict. A condition naming no column is refused.
- **`PURGE`, `TRUNCATE` and `DROP INDEXTABLES PARTITIONS` take something away for good.** The first two have a `DRY RUN`.
- Optional clauses must appear in the order shown.
- `TANTIVY4SPARK` is accepted in place of `INDEXTABLES`, with a deprecation warning. `PURGE INDEXTABLE` is singular and has no older spelling.
- A statement that starts like an IndexTables command but does not match its syntax is a parse error. It is never run as something else.

## Search operators and functions

```text
<column> indexquery '<query>'
<column> TEXTSEARCH '<query>'
<column> FIELDMATCH '<query>'
indexqueryall('<query>')        * (indexquery | TEXTSEARCH | FIELDMATCH) '<query>'

indextables_indexquery(<column>, '<query>')      indextables_indexqueryall('<query>')
indextables_textsearch(<column>, '<query>')      indextables_textsearchall('<query>')
indextables_fieldmatch(<column>, '<query>')      indextables_fieldmatchall('<query>')

indextables_date_histogram(<column>, '<interval>'[, '<offset>'[, <min_doc_count>]])
indextables_histogram(<column>, <interval>[, <offset>[, <min_doc_count>]])
indextables_range(<column>, '<name>', <from>, <to>[, …])
```

`TEXTSEARCH` over all columns fails when any searched column is not tokenized, and `FIELDMATCH` when any is. See [IndexQuery](/guides/query/indexquery/) and [aggregates](/guides/query/aggregates/).

## Maintenance

```text
MERGE SPLITS <table>
  [WHERE <predicate>] [TARGET SIZE <size>]
  [MAX DEST SPLITS <n>] [MAX SOURCE SPLITS PER MERGE <n>]

PURGE INDEXTABLE <table>
  [OLDER THAN <n> (DAYS | HOURS)]
  [TRANSACTION LOG RETENTION <n> (DAYS | HOURS)]
  [DRY RUN]

TRUNCATE INDEXTABLES TIME TRAVEL <table> [DRY RUN]

DROP INDEXTABLES PARTITIONS FROM <table> WHERE <predicate>

(CHECKPOINT | COMPACT) INDEXTABLES <table>

REPAIR INDEXFILES TRANSACTION LOG '<source root>/_transaction_log'
  AT LOCATION '<target root>/_transaction_log'
```

| Clause | If you leave it out |
|---|---|
| `TARGET SIZE` | 5G. At least 1M. A file that has 45% of it is left as it is |
| `MAX DEST SPLITS` | `merge.maxGroupsPerRun` |
| `MAX SOURCE SPLITS PER MERGE` | 1,000. At least 2 |
| `OLDER THAN` | 7 days. With retention checks enabled, an age below the table's recorded minimum for orphan files is refused. That minimum defaults to 12 hours |
| `TRANSACTION LOG RETENTION` | `logRetention.duration`, 30 days by default. With retention checks enabled, the minimum is 24 hours |

See [maintenance](/guides/maintenance/overview/) and [what a purge returns](/guides/maintenance/purge/#what-a-purge-returns).

## Companions

Companion links on Delta and Iceberg source tables:

```text
LINK INDEXTABLES COMPANION '<companion root>' TO <source table>
  [NAME '<link name>'] [REGION '<region>'] [DRY RUN]

UNLINK INDEXTABLES COMPANION FROM <source table>
  [NAME '<link name>'] [REGION '<region>'] [DRY RUN]
```

Build the companion before linking it. See [link a source table to its companion](/guides/catalogs/companion-links/) for catalog lookup, named links and refusals.

```text
BUILD INDEXTABLES COMPANION FOR (DELTA | PARQUET | ICEBERG) '<source>'
  [SCHEMA SOURCE '<parquet file>']                 -- PARQUET
  [CATALOG '<name>' [TYPE '<type>']]               -- DELTA, ICEBERG
  [WAREHOUSE '<warehouse>']                        -- ICEBERG
  [EXPECT CATALOG IDENTITY '<identity>']           -- ICEBERG, REST catalog
  [INCLUDE COLUMNS ('<c>', …) | EXCLUDE COLUMNS ('<c>', …)]
  [INDEXING MODES ('<field>':'<mode>', …)]
  [FASTFIELDS MODE (HYBRID | DISABLED | PARQUET_ONLY)]
  [HASHED FASTFIELDS (INCLUDE | EXCLUDE) ('<c>', …)]
  [CLUSTERED BY {('<c>', …) | SOURCE | NONE}]
  [TARGET INPUT SIZE <size>]
  [WRITER HEAP SIZE <size>]
  [FROM VERSION <n>]                               -- DELTA
  [FROM SNAPSHOT <n>]                              -- ICEBERG
  [WHERE (<predicate> | ALL)]
  [INVALIDATE ALL PARTITIONS]
  [FULL]
  [TABLE ROOTS ('<name>' = '<uri>', …)]
  AT LOCATION '<companion root>'
  [DRY RUN]
  [WITH STREAMING POLL INTERVAL <n> (SECONDS | MINUTES)]

SET INDEXTABLES COMPANION SOURCE '<source table name>' AT <table> [DRY RUN]

SET INDEXTABLES TABLE ROOT '<name>' = '<uri>' AT <table>
UNSET INDEXTABLES TABLE ROOT '<name>' AT <table>
DESCRIBE INDEXTABLES TABLE ROOTS AT <table>
```

`FROM VERSION` and `FROM SNAPSHOT` are only for a companion that exists, and not for a point after its last sync. Without them a sync starts at the last one. `TARGET INPUT SIZE` is 2G and `WRITER HEAP SIZE` 1G if you leave them out.

Some clauses exclude each other:

- `INCLUDE COLUMNS` and `EXCLUDE COLUMNS`.
- `FROM VERSION` or `FROM SNAPSHOT` with `FULL` or `INVALIDATE ALL PARTITIONS`.
- `DRY RUN` and `WITH STREAMING`.
- `CATALOG` and a Delta table name that already starts with its catalog, such as `'main.logs.events'`.

`EXPECT CATALOG IDENTITY` stands in repair statements that IndexTables prints. The build stops if the session is configured for another catalog. You do not write it yourself. It cannot be combined with `WITH STREAMING`.

`CLUSTERED BY` takes one to four columns. `SET INDEXTABLES COMPANION SOURCE` records the new name of a [renamed source table](/guides/companions/sync/#after-renaming-the-source-table). See [clustering](/guides/companions/clustering/) for key selection and [companions](/guides/companions/overview/) for build options.

## Caches and prewarm

```text
PREWARM INDEXTABLES CACHE <table>
  [FOR SEGMENTS (<component>, …)] [ON FIELDS (<field>, …)]
  [WITH PERWORKER PARALLELISM OF <n>] [WHERE <predicate>] [ASYNC MODE]

WAIT FOR INDEXTABLES PREWARM JOBS [<table>] [JOB '<id>'] [TIMEOUT <seconds>]
DESCRIBE INDEXTABLES PREWARM JOBS

DESCRIBE INDEXTABLES DISK CACHE
FLUSH INDEXTABLES SEARCHER CACHE
FLUSH INDEXTABLES DISK CACHE
INVALIDATE INDEXTABLES TRANSACTION LOG CACHE [FOR <table>]
```

`<component>` is `TERM`, `POSTINGS`, `POSITIONS`, `FASTFIELD`, `FIELDNORM` or `STORE`, and for a companion also `PARQUET_FAST_FIELDS` or `PARQUET_COLUMNS`. See [caches and prewarm](/guides/operations/caches-and-prewarm/).

## Inspection

```text
DESCRIBE INDEXTABLES TRANSACTION LOG <table> [INCLUDE ALL]
DESCRIBE INDEXTABLES STATE <table>
DESCRIBE INDEXTABLES COMPONENT SIZES <table> [WHERE <predicate>]
DESCRIBE INDEXTABLES STORAGE STATS
DESCRIBE INDEXTABLES ENVIRONMENT
DESCRIBE INDEXTABLES MERGE JOBS
```

See [inspect tables and the cluster](/guides/operations/inspect/).

## Profiling

```text
(ENABLE | DISABLE) INDEXTABLES PROFILER
(DESCRIBE | RESET) INDEXTABLES PROFILER [CACHE]

SHOW INDEXTABLES TRACES
DESCRIBE INDEXTABLES PROFILE FOR LAST QUERY
DESCRIBE INDEXTABLES PROFILE FOR QUERY <id> [BY EXECUTOR]
EXPORT INDEXTABLES TRACE FOR QUERY <id> [TO '<uri>']
PROFILE INDEXTABLES CPU [FOR <n> SECONDS] [ON EXECUTORS (<id>, …)]
```

A query `<id>` is Spark's SQL execution number, such as `12`, or a quoted ID, `'sql:12'` or `'job:<uuid>'`. `SHOW INDEXTABLES TRACES` lists the collected queries. The output of these commands is still changing. See [profiling and traces](/guides/operations/profiling/).

## Spark SQL on tables by name

Standard Spark statements that work on IndexTables entries, and those that are refused, are listed in [use tables by name](/guides/catalogs/tables-by-name/).

## DataFusion

```text
CREATE EXTERNAL TABLE <name> STORED AS INDEXTABLES LOCATION '<root>'

indexquery(<column>, '<query>')
indexqueryall('<query>')
```

See [catalogs in DataFusion](/guides/catalogs/datafusion/).
