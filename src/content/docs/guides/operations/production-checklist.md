---
title: Production checklist
description: What to decide, configure, schedule and watch before a table serves real users.
sidebar: { order: 6 }
lid:
  reviewed: aa00f0b
  fingerprint: 9b57c73a6a67
  class: derived
  cites: [SPARK-CFG-CORE, SPARK-RD-MODE, SPARK-RD-ACC, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-DROP, SPARK-WR-HOOK, SPARK-WR-CMT, SPARK-OPS-DST, SPARK-OPS-DCS, SPARK-OPS-STATUS, CORE-STO-OP, SPARK-SYNC-STRM]
engine: [spark]
---

**This release, `0.1.0-alpha.1`, is an alpha. Use it with data that you can create again.** Work through this list once for each table, to try IndexTables under real conditions. Read the [known limits](/reference/known-limits/) first, and check [availability](/reference/availability/) for each feature you depend on.

## Before the first write

- [ ] **Choose the kind of table.** [Standalone or companion](/concepts/standalone-and-companion/).
- [ ] **Choose how each string column is indexed.** `text` for searching inside, whole value for everything else. Changing it later means writing the table again. See [field types](/guides/tables/field-types/).
- [ ] **Choose partition columns.** Usually a date that almost every query filters on. They are fixed by the first write. See [partitioning](/guides/tables/partitioning/).
- [ ] **Choose an empty location**, not inside another table, on storage that supports writes. See [versions and compatibility](/reference/compatibility/#storage).

## Cluster settings

Set these when the application starts:

```text
spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions
spark.indextables.cache.disk.path=/fast-local-disk/indextables-cache
```

On Spark 4.2, using tables by name also needs `spark.sql.catalog.spark_catalog=io.indextables.spark.catalog.IndexTablesSessionCatalog`, unless [Delta's or Iceberg's catalog](/guides/catalogs/delta-and-iceberg/) is set there.

- [ ] The disk cache directory exists and is writable on every executor. No other application uses it.
- [ ] Executors and the driver have [room outside the Java heap](/guides/operations/memory-and-tuning/#where-memory-goes).
- [ ] Credentials come from a role or a secret store, not from code, and are [given when the application starts](/guides/storage/security/#keep-keys-out-of-sparks-plans-and-event-log). `spark.redaction.regex` is set.
- [ ] Readers have [read permission only](/guides/storage/security/#permissions-on-storage). Writers may delete under `_transaction_log/_ixt_pending_writes/`, or a purge never frees anything.
- [ ] The driver's log has no warning about an unrecognized `spark.indextables.` setting.

## Decide what queries may do

- [ ] **Read mode.** Keep the default `read.mode=exact` for jobs that need every matching row. Add a `LIMIT` for interactive search. See [read modes](/guides/query/read-modes/).
- [ ] **When the index cannot answer.** For aggregates the default is to refuse the query; allow Spark to compute them where that is acceptable. For other filters choose `warn` or `refuse` with `acceleration.policy`, so that a slow query does not go unnoticed. See [filters](/guides/query/filters/#when-the-index-cannot-answer).

## Schedule

| Task | When | Why |
|---|---|---|
| [`MERGE SPLITS`](/guides/maintenance/merge-splits/) on partitions that were written | After loads, or once a day; or turn on `mergeOnWrite.enabled` | A query opens fewer files |
| [`PURGE INDEXTABLE`](/guides/maintenance/purge/) | Once a day | Replaced files stay in storage, and are paid for, until a purge |
| `DROP INDEXTABLES PARTITIONS` | When data expires | The purge that follows frees the space |
| [Companion sync](/guides/companions/sync/) | As often as readers need new rows, and before the source is vacuumed | A companion points at source files, which must still exist |

- [ ] The first purge of each table ran with `DRY RUN`, and someone read the result.
- [ ] On an S3-compatible store other than AWS, the purge does not report `cleanup skipped`. See [when a purge deletes nothing](/guides/maintenance/purge/#when-a-purge-deletes-nothing).
- [ ] The purge retention is longer than the longest query, and no `TRUNCATE` runs beside a write of more than an hour.
- [ ] Jobs read the `status` of a command. `MERGE SPLITS` and `PURGE` return it in `metrics.status`. For a purge, read [`metrics.message`](/guides/maintenance/purge/#what-a-purge-returns) too: `success` can also mean that nothing was deleted, or that files of old versions were.
- [ ] Jobs that drop partitions [name them](/guides/maintenance/overview/#conditions-on-partitions), and nobody drops a database that [holds an index](/guides/catalogs/tables-by-name/#drop-a-table-or-a-database).

## Watch

| Signal | Where | What it tells you |
|---|---|---|
| `postCommitFailures.*` and `checkpointBacklogWarnings` | The `indextables` source in Spark's metrics | A merge, purge or checkpoint after a write fails. The writes themselves succeed, so nothing else shows it |
| `needs_compaction`, `num_files` | `DESCRIBE INDEXTABLES STATE` | The table's log or file count is growing. The numbers are those of the last checkpoint, and zero before the first |
| `status`, `usage_percent` | `DESCRIBE INDEXTABLES DISK CACHE` | An executor runs without its cache, or the cache is full |
| `accelerationFallbacks` | The scan in the Spark UI | Spark computes what the index could not |
| `IndexTablesConflictException` | Job errors | Two jobs [write to the same partitions](/concepts/concurrency/) |

## Before you change something

- [ ] **Upgrade:** read [versions and compatibility](/reference/compatibility/). Run maintenance from one version only.
- [ ] **Restore a table from a backup:** stop every job that reads or writes it first, and copy the whole folder. If it is the source of a companion, sync the companion once afterwards. See [undo and recover](/guides/maintenance/undo/).
- [ ] **Move a table:** stop every job that uses it, copy the whole location, then `ALTER TABLE … SET LOCATION`. See [tables by name](/guides/catalogs/tables-by-name/#rename-move-and-drop).
- [ ] **Try it on a copy.** You have written, searched, merged and purged a small table with the same settings and permissions.
