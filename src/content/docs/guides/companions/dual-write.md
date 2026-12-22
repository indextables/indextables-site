---
title: Dual writes
description: Append to an existing Delta table and index the same files. Check prerequisites and recover when the companion trails.
sidebar: { order: 8 }
status: changing
lid:
  reviewed: 03d51a0
  fingerprint: ec0e15744d3d
  class: derived
  cites: [SPARK-DW, CORE-DW-TGT, CORE-DW-OUT, CORE-DW-SRC, CORE-SCM-STATE, CORE-SCM-CKPT, CORE-SCM-PUT, CORE-SWR-ADM, CORE-DW-DIST, SPARK-SYNC-DW, SPARK-OPS-LINK, CORE-STO-OP, CORE-SCM-TXN-002, CORE-DW-PRE, CORE-DW-API, SPARK-DW-CRED]
  docs: [high-level-design.md#Key Design Decisions, spark/dual-write/dual-write-design.md#Context and Design Philosophy, spark/dual-write/dual-write-design.md#Entry Points and Enabling, spark/dual-write/dual-write-design.md#User Documentation, spark/dual-write/dual-write-design.md#Verification and Catalogs, core/dual-commit/dual-commit-design.md#Log stores]
engine: [spark]
---

Spark can append rows to an existing Delta table and index the same Parquet files in its companion. The two tables commit separately. **Check the source commit before retrying a failed append.** Repeating it can insert the same rows twice.

## Prepare the target

1. [Build the companion](/guides/companions/delta/) over the whole Delta table. A companion restricted by a `WHERE` clause needs a sync instead. Complete a sync with [read-time deletes](/guides/companions/deletes/) enabled. The companion must have reached reader protocol 5.
2. Match the source schema. Leave out `partitionBy` to use the Delta table's partitioning. If you give it, name the Delta table's partition columns in the same order; letter case does not matter. Use Delta's own `ALTER TABLE` for schema changes and sync afterwards. A dual write refuses schema merging and schema replacement.
3. Choose a target. Use the companion root, its session-catalog entry, or the source name under a [lookup catalog](/guides/catalogs/companion-lookup/) with a [link](/guides/catalogs/companion-links/) to the companion.
4. Set `spark.indextables.dualWrite.enabled=true` in the Spark session **before loading a named target**. For a path write, you can set it on the write itself. See [configuration](/reference/configuration/) for the `dualWrite.*` settings.

A linked name fails if the linked root holds no table. A path write to an empty root creates a **standalone table**, even if a source points there. Build the companion before writing to that path.

## What to do after an append

If the companion trails the Delta table when the append starts, IndexTables first catches it up, within the limits of the `dualWrite.catchUp.*` settings. Where it cannot, it refuses the append and nothing is written. Sync the companion and try again.

Delta commits first. The companion then tries to cover that version, using the splits prepared during the write.

| Outcome | What to do |
|---|---|
| `current` | The companion covers the source commit. Query it normally. |
| `trailing` | The rows are committed to Delta. [Sync the companion](/guides/companions/sync/) to catch up. Do not repeat the append. |
| Source commit uncertain | Do not retry while the outcome is uncertain. Check the Delta commit log for the operation ID. |

A matching `indextables.dualWrite` tag in a Delta commit’s `commitInfo` identifies the operation that committed. If it matches your operation ID, sync the companion instead of appending again. Failure to find the tag alone does not establish that the write failed.

A trailing companion can accompany a successful statement. With `dualWrite.failOnTrailing=true`, Spark reports an error for that outcome. The error does not undo the Delta commit.

### Handle the outcome in code

These exceptions in the package `io.indextables.spark.dualwrite` tell you what happened to the rows. After any other exception, check the Delta commit log. Spark can wrap it, so look through the chain of causes.

| Exception | State of the Delta table |
|---|---|
| `DualWriteRefusedException` | Refused before any task ran. Nothing was written |
| `DualWriteNotCommittedException` | The rows were not committed |
| `DualWriteOutcomeUnknownException` | Unknown. Check the Delta commit log for the operation ID first |
| `DualWriteTrailingException` | **The rows are committed.** Raised only with `dualWrite.failOnTrailing=true`. Sync the companion |
| `DualWriteRowsCommittedException` | **The rows are committed**, and the statement was cancelled afterwards. Sync the companion |

## Delta tables in Unity Catalog

An append to an external Delta table in Unity Catalog works through the [lookup catalog](/guides/catalogs/companion-lookup/), for example `INSERT INTO idx.main.logs.events …`. A managed table with catalog-managed commits is refused.

- Write by that name, not by the companion's root. If the companion was built from a three-part name such as `main.logs.events`, an append to its root is refused.
- If a custom storage endpoint is configured, credentials from Unity Catalog cannot be used for the write. Set the [source's own credentials](/guides/storage/s3/#companion-sources-in-another-bucket-or-account).

## If the partition columns differ

A `partitionBy` that does not match the Delta table fails the append before any task runs and before anything is committed:

```text
The dual write to <source> names partition columns ["v", "p"], which differ from the Delta table's partition columns ["p"]
```

Remove `partitionBy` or correct it, then run the append again.

## Delta requirements

Use an independent input. Spark refuses inputs that overlap the source or companion, including a read of the same table. It also refuses an input whose storage paths it cannot list: a DataFrame built from an RDD or from Python rows, one read over JDBC, or a `foreachBatch` micro-batch. Write such rows to files or a table first, then append from there. Use the source engine for overwrites and operations that read their own target, then sync.

A dual write publishes a version file by atomic creation. The log-store check relies on **every Delta writer** using the configuration declared by this session.

- Any `S3DynamoDBLogStore` declaration blocks the write. So do conflicting settings under the two Delta prefixes or setting both a global class and a class for the target scheme.
- S3 and local file systems require `spark.indextables.dualWrite.delta.allowSingleDriverLogStore=true`. Use this only if you can exclude concurrent writers that could replace a version file.
- The log-store check accepts Azure and GCS with no class, Delta's corresponding service class or its delegating store. Other combinations require the same opt-in. The [storage write restrictions](/guides/storage/azure-gcs/) still apply. The opt-in cannot enable a backend or bypass the atomic creation requirement.

Delta tables with legacy writer versions 3 through 6 are refused, even without an explicit check constraint. On a table with writer features, `checkConstraints` and `identityColumns` also block the append. Catalog-managed or coordinated commits are unsupported. A table whose `delta.logRetentionDuration` or `delta.deletedFileRetentionDuration` is two hours or less is refused. For a refused table, write with its own engine and sync.

A dual write uses the table's `delta.checkpointInterval` for checkpoints and removes no Delta log files.

## Availability

[Dual writes are partial](/reference/availability/). Iceberg, creating a source and companion together, row-level statements and optimized task sizing are planned. Delta overwrites are deferred.
