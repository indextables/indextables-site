---
title: Delta companions
description: Build a companion over a Delta table by path or by name, with incremental sync, deletion vectors and column mapping.
sidebar: { order: 3 }
lid:
  reviewed: 0b30cc4
  fingerprint: db21cd96279a
  class: derived
  cites: [SPARK-SYNC-DLT, SPARK-SYNC-INC, SPARK-SYNC-WM, SPARK-SYNC-DEL, CORE-SRD-DLT, CORE-SRD-DEL, CORE-DKE, SPARK-DW-ENT, CORE-DW-TGT, CORE-DW-OUT, SPARK-CFG-CRED, SPARK-SYNC-CMD, SPARK-SYNC-SRC, SPARK-SYNC-VAL]
engine: [spark]
---

## By path

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/events/_indextables';
```

Name every column whose words you want to search in `INDEXING MODES` at the first build. A companion may live outside the Delta table's directory, or inside it in a folder whose name starts with `_` or `.`, as here. Creating one inside under any other name is refused, because Delta's `VACUUM` would delete its files.

## By name

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 'main.logs.events'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/indexes/events';
```

A name is resolved to a location, and to credentials for it, through Unity Catalog, so the [Unity Catalog credential provider](/guides/catalogs/unity-catalog/) must be configured. This is how a companion is built over a governed table without static keys. For a Delta table in any other catalog, such as a Hive Metastore, give its path.

For Delta, `CATALOG` is only the first part of that name. `'logs.events' CATALOG 'main'` and `'main.logs.events'` mean the same table; giving both the three-part name and `CATALOG` is refused. A path needs neither. The companion remembers the catalog.

## Keeping it current

Run the same command again. The companion remembers the Delta version it last covered, its *watermark*, and applies only the commits since then: files added are indexed, and index files whose source files were removed are invalidated.

It reconciles against the whole table instead when the gap is larger than `companion.sync.maxIncrementalCommits`, or when Delta's log cleanup has removed a commit it needs. To apply again the changes made after an earlier version:

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  FROM VERSION 1200
  AT LOCATION 's3://my-bucket/events/_indextables';
```

`FROM VERSION` is for a companion that exists, and the version cannot be later than its watermark. A first build indexes the whole table, with or without the clause.

See [keep a companion in sync](/guides/companions/sync/) for scheduling, streaming and failure behavior.

## Deletes and updates

Once synced, the companion excludes rows covered by Delta deletion vectors. [Row-level deletes](/guides/companions/deletes/) describes the two ways this is done. To write rows and update the companion in one step, see [dual writes](/guides/companions/dual-write/).

## Column mapping

Tables with column mapping in `name` or `id` mode are supported. Columns are indexed and queried under their logical names. Renaming a column after the companion was built makes the next sync fail, and the companion must be [rebuilt](/guides/companions/sync/#when-a-rebuild-is-needed). A field inside a struct is different: [renaming one](/guides/operations/troubleshooting/#known-defects) is not handled correctly yet.

## What is refused

A sync fails with `IndexTablesUnsupportedException`, naming the cause, when the source:

- needs a Delta reader version above 3;
- uses a reader feature other than `columnMapping`, `timestampNtz`, `v2Checkpoint`, `vacuumProtocolCheck`, `deletionVectors` and the Variant features. For example, a table with Delta's type widening enabled is refused;
- uses a column-mapping mode other than `none`, `name` or `id`;
- has a `timestamp_ntz` partition column;
- uses catalog-managed or coordinated commits.

A sync also fails before committing anything if the source's table identity changed, or if its version is behind the companion's watermark. Both mean the path now holds a different table.

A `variant` column must be excluded with `EXCLUDE COLUMNS`.
