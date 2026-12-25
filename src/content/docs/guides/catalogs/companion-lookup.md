---
title: Companion lookup catalog
description: A catalog that lets you query a companion under its source table's name, with per-region index roots.
sidebar: { order: 7 }
lid:
  reviewed: 532725d
  fingerprint: 03452b4d12e6
  class: derived
  cites: [SPARK-OPS-CAT, SPARK-CAT-CMP, SPARK-OPS-LINK, SPARK-DW-ENT, SPARK-DW-TGT-002, CORE-DW-TGT, SPARK-SYNC-CMD, SPARK-SYNC-ICE]
  docs: [spark/operations/operations-design.md#IndexTables catalog]
engine: [spark]
---

People know their tables by name: `prod.logs.events`. The companion lookup catalog lets them search the companion of that table without knowing where the index is stored.

```sql
-- The source table
SELECT count(*) FROM prod.logs.events;

-- Its companion: the same name, under the lookup catalog
SELECT ts, message FROM idx.prod.logs.events
WHERE message indexquery 'timeout';
```

## Set it up

**1. Configure the catalog** under any name; `idx` here.

```text
spark.sql.catalog.idx=io.indextables.catalog.IndexTablesCatalog
```

**2. Build the companion** before linking it. This example uses an Iceberg table in a REST catalog. Statements that name an Iceberg table, such as `LINK` and `ALTER TABLE` below, need [Iceberg's runtime](/guides/companions/dual-write/#what-you-can-do), which exists for Spark 3.5. With a Delta source the steps work on both Spark versions.

```sql
BUILD INDEXTABLES COMPANION FOR ICEBERG 'logs.events'
  CATALOG 'prod' TYPE 'rest'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/indexes/_indextables';
```

**3. Link the source table to the companion** with `LINK` (recommended). The link records the companion root itself and sets the relative path to `.`.

```sql
LINK INDEXTABLES COMPANION 's3://my-bucket/indexes/_indextables'
  TO prod.logs.events;
```

To set the source properties manually instead, use `ALTER TABLE`:

```sql
ALTER TABLE prod.logs.events SET TBLPROPERTIES (
  'indextables.companion.indexroot' = 's3://my-bucket/indexes',
  'indextables.companion.tableroot.relativepath' = '_indextables'
);
```

## How a name resolves

`idx.<sourceCatalog>.<namespace>.<table>` names the source table `<namespace>.<table>` in `<sourceCatalog>`. The lookup catalog reads that table's properties and joins a root with a relative path:

| Property on the source table | Meaning |
|---|---|
| `indextables.companion.indexroot.<region>` | The index root for one region. Used when it matches the region the session runs in |
| `indextables.companion.indexroot` | The index root otherwise |
| `indextables.companion.tableroot.relativepath` | The path of the index under the root. Use `.` for the root itself. When it is not set, `_indextables` is used |

## Per-region roots

One source table, shared through a global metastore, can name a replica of its index in each region. Each cluster reads the replica near it.

```sql
ALTER TABLE prod.logs.events SET TBLPROPERTIES (
  'indextables.companion.indexroot'            = 's3://indexes-us-east-1/logs',
  'indextables.companion.indexroot.eu-west-1'  = 's3://indexes-eu-west-1/logs',
  'indextables.companion.indexroot.ap-south-1' = 's3://indexes-ap-south-1/logs'
);
```

The region is taken from `spark.indextables.aws.region`, then the Hadoop setting `fs.s3a.endpoint.region`, then the `aws.region` system property, then the `AWS_DEFAULT_REGION` and `AWS_REGION` environment variables.

## What it is and is not

- **Writes.** Enable [dual writes](/guides/companions/dual-write/) before loading a name, and you can append to a Delta or Iceberg source, run `MERGE INTO`, `UPDATE` and `DELETE FROM` on it, and create an Iceberg table together with its companion. Without them the catalog is read-only. It never renames or drops tables.
- **It holds no entries.** Everything is derived from the source table's properties on each lookup, and cached per session for a time set by the catalog option `spark.sql.catalog.idx.catalog.cache.ttl.minutes`: 15 minutes unless you set it, and `0` for no cache. A link changed outside the session is seen once that time has passed.
- **It does not grant access.** The index is opened by its location with the credentials for that location, exactly as a read by path. Permission on the source table is needed to look the name up, and does not by itself allow reading the index.
- **Commands accept its names.** `PREWARM INDEXTABLES CACHE idx.prod.logs.events` works like any other name.

Select a named link with the catalog option `companion.link`. The same option on a scan or write fails planning. Create or remove the source-table properties it follows with [companion link statements](/guides/catalogs/companion-links/).

## Or register the companion directly

A companion can also be registered as an ordinary entry in the session catalog:

```sql
CREATE TABLE logs.events_idx USING indextables
LOCATION 's3://my-bucket/indexes/_indextables';
```

When a companion is reachable both ways, the two must agree: resolving the entry checks that its location is one of the roots the source table's properties name, and fails with both lists if it is not.
