---
title: Dual writes
description: Write a Delta or Iceberg table and its index in one step, create both together, and recover when the companion trails.
sidebar: { order: 8 }
lid:
  reviewed: aa00f0b
  fingerprint: c8756d82ff25
  class: derived
  cites: [SPARK-DW, CORE-DW-TGT, CORE-DW-OUT, CORE-DW-SRC, CORE-SCM-STATE, CORE-SCM-CKPT, CORE-SCM-PUT, CORE-SWR-ADM, CORE-DW-DIST, SPARK-SYNC-DW, SPARK-OPS-LINK, CORE-STO-OP, CORE-SCM-TXN-002, CORE-DW-PRE, CORE-DW-API, SPARK-DW-CRED, CORE-DW-CRT, CORE-DW-DML, CORE-DW-CMP, CORE-SCM-ICE, CORE-SCM-CRT]
  docs: [high-level-design.md#Key Design Decisions, spark/dual-write/dual-write-design.md#Context and Design Philosophy, spark/dual-write/dual-write-design.md#Entry Points and Enabling, spark/dual-write/dual-write-design.md#Creating a Table and Its Companion, spark/dual-write/dual-write-design.md#Row-Level Statements, spark/dual-write/dual-write-design.md#User Documentation, spark/dual-write/dual-write-design.md#Verification and Catalogs, core/dual-commit/dual-commit-design.md#Log stores]
engine: [spark]
---

A dual write puts rows into a Delta or Iceberg table and into its [companion](/guides/companions/overview/) in one step: Spark writes the Parquet files once, and the same files are indexed as they are written. The result is an ordinary Delta or Iceberg table that any engine can read, and an index that normally covers the new rows at once.

The two tables commit separately, the source table first. If the companion could not follow, the statement still succeeds, with a warning that the companion "ended trailing". **Check the source table before you retry a failed append.** Repeating it can insert the same rows twice.

## What you can do

| | Delta | Iceberg |
|---|---|---|
| Append to an existing table that has a companion | Yes | Yes, in a REST or AWS Glue catalog |
| Create the table and its companion in one statement | Refused. Create the table with Delta, then build its companion | Yes, in a REST or AWS Glue catalog |
| `MERGE INTO`, `UPDATE`, `DELETE FROM`, then sync | Yes, by name | Yes, by name |
| Overwrite, all of it or some partitions | Refused | Refused |
| Replace the table, or change its columns with the write | Refused | Refused |
| Write a stream directly | Refused | Refused |

**Iceberg and Spark versions.** A statement that names an Iceberg table needs Iceberg's own runtime for your Spark version, and Iceberg has not published one for Spark 4.2 yet. So use Spark 3.5 for `INSERT`, `MERGE INTO`, `UPDATE`, `DELETE FROM` and `CREATE TABLE` on Iceberg names. On Spark 4.2 you can build, sync and search a companion of an Iceberg table, and append to both through the companion's folder.

For what is refused, write the source table with its own engine and then [sync the companion](/guides/companions/sync/).

## Turn it on

Set `spark.indextables.dualWrite.enabled=true` in the Spark session **before loading a named target**. For a path write, you can set it on the write itself. The session also needs the [IndexTables extension](/start/install/): without it, IndexTables cannot tell what a write reads, and refuses it. The other settings are under `dualWrite.*` in the [configuration reference](/reference/configuration/).

While it is off, a companion changes only through a sync, and nothing on this page applies.

## Append to a table that has a companion

1. [Build the companion](/guides/companions/overview/) over the whole table. A companion restricted by a `WHERE` clause needs a sync instead. Complete a sync with [read-time deletes](/guides/companions/deletes/) enabled. The companion must have reached reader protocol 5.
2. Match the source schema. Leave out `partitionBy` to use the source table's partitioning. If you give it, name the table's partition columns in the same order; letter case does not matter. Use the table's own `ALTER TABLE` for schema changes and sync afterwards.
3. Name the target in one of these ways:
   - the source name under a [lookup catalog](/guides/catalogs/companion-lookup/), when the table has a [link](/guides/catalogs/companion-links/) to the companion;
   - the companion's root;
   - the companion's entry in the session catalog.

```sql
INSERT INTO idx.prod.logs.events
SELECT * FROM staging.events_today;
```

```python
(new_events.write.format("indextables")
  .option("spark.indextables.dualWrite.enabled", "true")
  .mode("append")
  .save("s3://my-bucket/indexes/events"))
```

A companion built from a [Unity Catalog name](#delta-tables-in-unity-catalog) is written by that name only.

A linked name fails if the linked root holds no table. A path write to an empty root creates a **standalone table**, even if a source points there. Build the companion before writing to that path.

**Use an independent input.** An append that reads the source table or the companion is refused. So is an input whose storage paths cannot be listed: a DataFrame from `createDataFrame` or an RDD, one after `checkpoint()`, one read over JDBC, or the batch of `foreachBatch`. Write such rows to files or a table first, then append from there.

**File sizes.** Each task makes at least one data file for each partition it has rows for. Many small tasks therefore make many small files: reduce the tasks first, for example with `new_events.coalesce(4)`. The settings under `dualWrite.optimizeWrite.` have no effect yet. All rows of a partition go to one task, so one very large partition makes one slow task. [`MERGE SPLITS`](/guides/maintenance/merge-splits/) combines the index files; the source table's own compaction combines its data files.

## Create an Iceberg table with its index

Under a lookup catalog, `CREATE TABLE` creates the Iceberg table, links it, and builds its companion. `AS SELECT` then writes the rows as a dual write.

```sql
CREATE TABLE idx.prod.logs.events (ts TIMESTAMP, service STRING, message STRING)
USING iceberg
LOCATION 's3://my-bucket/warehouse/logs/events'
TBLPROPERTIES (
  'spark.indextables.dualWrite.create.indexingModes' = '{"message":"text"}'
);
```

- **`idx` is the lookup catalog and `prod` the Iceberg catalog.** `prod` must be a REST catalog or AWS Glue.
- **Where the index goes.** With a `LOCATION`, the companion is created in `_indextables` under it. To choose another place, set the table property `indextables.companion.indexroot`. One of the two is required, and the companion's root must be empty.
- **How it is indexed.** The `dualWrite.create.*` settings take the place of the clauses of `BUILD INDEXTABLES COMPANION`. Give them as table properties, options or session settings. They are not stored in the Iceberg table.
- **`IF NOT EXISTS`** leaves an existing table as it is.
- **A warehouse on a local path** needs its scheme, `file:///…`, unless the statement names a `LOCATION`. Otherwise `AS SELECT` fails with `Invalid created pair receipt` and leaves an empty table and an empty companion. Drop the table and delete the companion's folder before you try again.

If the statement fails after the table was created, the table stays. The error says what exists and gives the `BUILD INDEXTABLES COMPANION` statement that completes the pair. For a REST catalog that statement can contain `EXPECT CATALOG IDENTITY`, which stops the repair if the session is configured for another catalog. Run it as printed; do not repeat the `CREATE TABLE`.

A `CREATE TABLE` under a catalog configured with a [link name](/guides/catalogs/companion-links/#named-links-and-regions) is refused. Create the table with its default link, then link further companions.

## Change or delete rows

Under a lookup catalog, `MERGE INTO`, `UPDATE` and `DELETE FROM` are run by Delta or Iceberg itself. IndexTables checks the companion first, lets the source engine make the change, and then syncs the companion.

```sql
DELETE FROM idx.prod.logs.events WHERE user_id = 'u-48213';
```

- The table's own Spark library must be installed and configured, as for any such statement.
- The statement's own condition cannot use `indexquery`: it is refused before it starts. Choose the rows in the source of a `MERGE` instead, as below.
- The same statement under the source table's own name works as before. The companion then trails until the next sync.
- If the error says that the outcome is unknown, look at the source table before you run the statement again. It may already have been applied.

```sql
MERGE INTO idx.prod.logs.events AS t
USING (SELECT id FROM idx.prod.logs.events WHERE message indexquery 'healthcheck') AS s
ON t.id = s.id WHEN MATCHED THEN DELETE;
```

**Spark 3.5 with Iceberg 1.10.1.** Leave `org.apache.iceberg.spark.extensions.IcebergSparkSessionExtensions` out of `spark.sql.extensions`, and keep the Iceberg jar and catalog settings. With that extension and dual writes off, an `UPDATE` under a lookup catalog stops with a `MatchError` instead of a clear refusal. The way out is to turn dual writes on.

## What to do after a write

If the companion trails the source table when the write starts, IndexTables first catches it up, within the limits of the `dualWrite.catchUp.*` settings. Where it cannot, it refuses the write and nothing is written. Sync the companion and try again.

The source table commits first. The companion then tries to cover that version, using the index files prepared during the write.

| Outcome | What to do |
|---|---|
| `current` | The companion covers the source commit. Query it normally. |
| `trailing` | The rows are committed to the source table. [Sync the companion](/guides/companions/sync/) to catch up. Do not repeat the append. |
| Source commit uncertain | Do not retry while the outcome is uncertain. Check the source table for the operation ID. |

The operation ID is recorded under `indextables.dualWrite`: in the `commitInfo` of a Delta commit, or in the summary of an Iceberg snapshot. If it matches your operation ID, sync the companion instead of appending again. Failure to find it alone does not establish that the write failed.

A trailing companion can accompany a successful statement. With `dualWrite.failOnTrailing=true`, Spark reports an error for that outcome. The error does not undo the source commit.

### Handle the outcome in code

These exceptions in the package `io.indextables.spark.dualwrite` tell you what happened to the rows. After any other exception, check the source table. Spark can wrap it, so look through the chain of causes.

| Exception | State of the source table |
|---|---|
| `DualWriteRefusedException` | Refused before any task ran. Nothing was written |
| `DualWriteNotCommittedException` | The rows were not committed |
| `DualWriteOutcomeUnknownException` | Unknown. Check the source table for the operation ID first |
| `DualWriteTrailingException` | **The rows are committed.** Raised only with `dualWrite.failOnTrailing=true`. Sync the companion |
| `DualWriteRowsCommittedException` | **The rows are committed**, and the statement was cancelled afterwards. Sync the companion |

### If the partition columns differ

A `partitionBy` that does not match the source table fails the append before any task runs and before anything is committed:

```text
The dual write to <source> names partition columns ["v", "p"], which differ from the Delta table's partition columns ["p"]
```

Remove `partitionBy` or correct it, then run the append again.

## Iceberg requirements

- **Catalog.** REST and AWS Glue. A table in a Hive Metastore, Unity Catalog, S3 Tables, or a Hadoop or SQL catalog is refused; build a companion and sync it where the [source catalog is supported](/guides/companions/iceberg/#catalogs). Writes through a REST catalog are tested end to end. Writes through Glue are tested against an emulated Glue service, not yet against AWS.
- **Table format** version 1 or 2, with Parquet data files, and metadata and data under the table's location.
- **The main branch.** A write to a branch or tag, or one staged for write-audit-publish, is refused.
- **Changed tables.** After a top-level `ADD COLUMN`, run [an explicit sync](/guides/companions/iceberg/#keeping-it-current) before the next dual write. The sync can record the new column at the current snapshot. Without it, the first dual write fails with `a batch of … columns was given for a table of … columns` and writes nothing; run it again. For a new member of an indexed struct, build a new companion. After a partitioning change or a renamed struct field, [check the source files](/guides/companions/iceberg/#fields-inside-a-struct) before rewriting them and building a new companion.
- **Other refusals:** column defaults, a location provider or a data folder of the table's own, Iceberg's object-storage file layout, and its write-audit-publish mode.
- **Orphan-file cleanup.** Iceberg's `remove_orphan_files` must not delete files younger than `dualWrite.iceberg.orphanFileGrace`. If yours uses a shorter age, lower the setting to match. A value that leaves a commit too little time is refused.
- **Catalog-issued credentials** must cover the whole table location. Otherwise configure the [source's own credentials](/guides/storage/s3/#companion-sources-in-another-bucket-or-account).

## Delta requirements

A dual write publishes a version file by atomic creation. The log-store check relies on **every Delta writer** using the configuration declared by this session.

- Any `S3DynamoDBLogStore` declaration blocks the write. So do conflicting settings under the two Delta prefixes or setting both a global class and a class for the target scheme.
- S3 and local file systems require `spark.indextables.dualWrite.delta.allowSingleDriverLogStore=true`. With it you state that **one Spark application writes the table, and that all of its writes that may overlap are dual writes**. IndexTables keeps the dual writes of one application apart. It cannot protect them from Delta itself: if Delta writes the table meanwhile, from another application or in the same one by the table's own name or path, a stream included, **the rows of the dual write can be lost while both writes report success**. Run such writes one after the other.
- The log-store check accepts Azure and GCS with no class, Delta's corresponding service class or its delegating store. Other combinations require the same opt-in. The [storage write restrictions](/guides/storage/azure-gcs/) still apply. The opt-in cannot enable a backend or bypass the atomic creation requirement.

Delta tables with legacy writer versions 3 through 6 are refused, even without an explicit check constraint. Tables with `CHECK` constraints, invariants, identity, generated or default-value columns, or `CHAR`, `VARCHAR` or Variant columns are refused, and so are tables with a `delta.` property that this release does not know. Catalog-managed or coordinated commits are unsupported. A table whose `delta.logRetentionDuration` or `delta.deletedFileRetentionDuration` is two hours or less is refused. For a refused table, write with its own engine and sync.

A dual write uses the table's `delta.checkpointInterval` for checkpoints and removes no Delta log files.

### Delta tables in Unity Catalog

An append to an external Delta table in Unity Catalog works through the [lookup catalog](/guides/catalogs/companion-lookup/), for example `INSERT INTO idx.main.logs.events …`. A managed table with catalog-managed commits is refused.

- Write by that name, not by the companion's root. If the companion was built from a three-part name such as `main.logs.events`, an append to its root is refused.
- If a custom storage endpoint is configured, credentials from Unity Catalog cannot be used for the write. Set the [source's own credentials](/guides/storage/s3/#companion-sources-in-another-bucket-or-account).

## Availability

Sizing the tasks of a write for larger files is planned. Overwrites, and creating a Delta table with its companion, are deferred. To take a dual write back, use the source table's own means, such as Delta's `RESTORE`, and sync the companion.
