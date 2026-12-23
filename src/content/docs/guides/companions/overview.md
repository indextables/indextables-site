---
title: Index a table you already have
description: What a companion table is, how to build one over Delta, Iceberg or Parquet, and how to query it.
sidebar: { order: 1 }
lid:
  reviewed: 0b30cc4
  fingerprint: 8df5c293904c
  class: derived
  cites: [SPARK-SYNC-CMD, SPARK-SYNC-OUT, SPARK-SYNC-META, CORE-CF-MAN, CORE-CF-FAST, CORE-SRCH-CMP, SPARK-DW-ENT, CORE-DW-TGT, CORE-DW-OUT, CORE-TAIL, SPARK-OPS-LINK, SPARK-SYNC-DLT, SPARK-SYNC-ICE, SPARK-SYNC-PQ, DF-AD-SCAN, SPARK-SYNC-PLAN-3501, SPARK-SYNC-DIFF-3501, SPARK-SYNC-STRM, SPARK-STR-CMP, SPARK-SYNC-VAL, SPARK-SYNC-CFG, SPARK-OPS-ROOT, CORE-CSP-ROOT, SPARK-RD-EXEC]
  docs: [spark/companion-sync/statement/statement-design.md#Grammar]
engine: [spark, datafusion]
---

A **companion** is an index over an existing table. Your rows stay in the Delta, Iceberg or Parquet files they are in. The companion holds a search index that points into those files, in its own location with its own transaction log.

Use a companion when the table already exists and other tools depend on it. Use a [standalone table](/guides/tables/write/) when IndexTables can own the data.

## Build one

One command builds a companion, and running it again brings the companion up to date.

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/indexes/events';
```

`INDEXING MODES` names the columns whose words you want to search. A string column that you do not name is indexed as one whole value: a search finds it only when it matches the complete string.

| Source | Guide |
|---|---|
| Delta table, by path or by name | [Delta companions](/guides/companions/delta/) |
| Iceberg table in a REST, Glue or Hive Metastore catalog | [Iceberg companions](/guides/companions/iceberg/) |
| Directory of Parquet files | [Parquet companions](/guides/companions/parquet/) |

## Query it

Read the companion's location like any IndexTables table. Search, filters and aggregates work as they do on a standalone table.

```python
events = spark.read.format("indextables").load("s3://my-bucket/indexes/events")
events.where("message indexquery 'timeout' AND day = '2026-11-01'").show()
```

To query a companion under its source table's name, [link the two](/guides/catalogs/companion-links/) and use the [companion lookup catalog](/guides/catalogs/companion-lookup/).

For a Delta or Iceberg table, a [dual write](/guides/companions/dual-write/) can add rows and update the companion in one step. If the companion trails the source, sync it. [Reading rows that are not synced yet](/guides/companions/unsynced-rows/) is planned.

A query uses the index to find matching rows, then reads those rows from the source files. So:

- **The reader needs credentials for both** the companion's location and the source table's storage. See [credentials for sources](/guides/storage/s3/#companion-sources-in-another-bucket-or-account).
- **Columns left out of the index are still returned** and can still be filtered. Common filters are [applied while reading the source](/guides/query/filters/#companion-tables), and can skip source files and row groups.

## Common clauses

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  INCLUDE COLUMNS ('ts', 'service', 'user_id', 'message')
  INDEXING MODES ('message':'text')
  FASTFIELDS MODE HYBRID
  WHERE day >= '2026-10-01'
  AT LOCATION 's3://my-bucket/indexes/events'
  DRY RUN;
```

| Clause | Effect |
|---|---|
| `INCLUDE COLUMNS` / `EXCLUDE COLUMNS` | Which columns are indexed. The rest stay readable from the source |
| `INDEXING MODES` | How each column is indexed, as for [standalone tables](/guides/tables/field-types/), plus compact modes for long strings |
| `FASTFIELDS MODE` | Where fast data for filters and aggregates comes from; see below |
| `HASHED FASTFIELDS INCLUDE` / `EXCLUDE` | Which string columns get a compact hash for grouping |
| `CLUSTERED BY` | [Group files by a clustering key](/guides/companions/clustering/) during sync |
| `WHERE` | Index only the partitions matching a partition predicate. The source must be partitioned. `WHERE ALL` clears a stored predicate |
| `TARGET INPUT SIZE`, `WRITER HEAP SIZE` | How much source data goes into one index file, and the memory to build it |
| `FULL` | Reconcile against the whole source instead of syncing incrementally |
| `DRY RUN` | Report what would be done and change nothing |
| `TABLE ROOTS` | Register [copies of the source](#read-from-a-copy-of-the-source) in other locations |
| `WITH STREAMING POLL INTERVAL` | Keep running and sync on an interval. See [keep a companion in sync](/guides/companions/sync/) |

Clauses must appear in the order of the [SQL reference](/reference/sql-commands/).

The companion remembers its column, indexing-mode and fast-field choices, so later syncs need not repeat them. Giving a different choice to an existing companion fails: those settings change only with a [rebuild](/guides/companions/sync/#when-a-rebuild-is-needed).

**Tables with many string columns.** By default a build creates a compact hash for each indexed string column, except those in `text` mode. If there are more of them than `companion.maxAutomaticHashedFastfields` allows, the build fails before writing anything. Name the columns you group by with `HASHED FASTFIELDS INCLUDE ('service', 'user_id')`, or limit what is indexed with `INCLUDE COLUMNS` or `EXCLUDE COLUMNS`.

### Fast-field modes

| Mode | Fast data in the index | Trade-off |
|---|---|---|
| `HYBRID` | Numbers, booleans, dates and IP addresses. Strings are served from the source Parquet | Smaller index; string aggregates read the source |
| `DISABLED` | Everything, strings included | Largest index; aggregates never touch the source |
| `PARQUET_ONLY` | Nothing; all served from the source Parquet | Smallest index |

### Compact modes for long strings

Companions accept indexing modes that keep the index small when a column holds long or highly unique strings:

| Mode | Keeps |
|---|---|
| `exact_only` | A hash of the whole value. Answers `=` and `IN`, nothing else |
| `text_uuid_exactonly` | Tokenized text with UUIDs removed, plus one hash per UUID so they can still be found exactly |
| `text_uuid_strip` | Tokenized text with UUIDs removed |
| `text_custom_exactonly:<regex>`, `text_custom_strip:<regex>` | The same, for a pattern you supply |
| `text_and_string` | Both words and the whole value |

## What the command returns

A batch build returns one row with the companion and source locations, a `status` of `success`, `no_action` or `dry_run`, file counts, bytes read and written, and the duration.

For Delta and Iceberg, `source_version` reports the watermark after the sync. A `DRY RUN` reports the watermark the sync would reach and leaves the companion unchanged. For Parquet directories, `source_version` is null.

## Read from a copy of the source

If the source's files are also kept in another place, such as a replica in a second region, readers there can use the copy. Register it under a name:

```sql
SET INDEXTABLES TABLE ROOT 'eu' = 's3://replica-eu/events'
  AT 's3://my-bucket/indexes/events';
```

Then choose it on the read:

```python
events = (spark.read.format("indextables")
  .option("spark.indextables.companion.tableRootDesignator", "eu")
  .load("s3://my-bucket/indexes/events"))
```

- The copy must hold the same files under the same relative paths. IndexTables does not copy or check them. A query that needs a missing file fails and names the file.
- A name that is not registered fails, and the error lists the registered names. So set the option on one read. In the session it would apply to every companion you read.
- Reading the copy uses the [source credentials](/guides/storage/s3/#companion-sources-in-another-bucket-or-account).
- Syncs always read the original source.
- A first build can register names with `TABLE ROOTS ('eu' = 's3://replica-eu/events')`. For a companion that exists, use `SET INDEXTABLES TABLE ROOT`: a sync that finds nothing to do does not record new names.

To list and remove names:

```sql
DESCRIBE INDEXTABLES TABLE ROOTS AT 's3://my-bucket/indexes/events';
UNSET INDEXTABLES TABLE ROOT 'eu' AT 's3://my-bucket/indexes/events';
```

Giving the location of a source directly on a read is refused. Use a registered name.

## The source must not change underneath

A companion's index points at specific source files. Those files must stay byte-identical for as long as an index that references them can be queried.

- Normal Delta and Iceberg writes are fine: they add and remove files, and the next sync follows.
- **Do not rewrite or delete referenced files outside the table format**, and do not vacuum files that a not-yet-synced companion still references. Sync first, then clean up.
- A file replaced in place by another of the same size can go undetected. That needs a rebuild.

## Limits

- Variant columns must be excluded with `EXCLUDE COLUMNS`.
- `CHAR`, `VARCHAR` and collated string columns are indexed as plain strings, so comparisons can differ from Spark's for padded or non-binary-collated values.
- **Renamed fields inside a struct can give wrong values.** See [renamed nested fields](/guides/operations/troubleshooting/#known-defects) before you index a Delta or Iceberg table in which such a field was renamed, or dropped and added again.
- Companions cannot be read as a stream.
- Building and syncing run in Spark. DataFusion reads companions.
