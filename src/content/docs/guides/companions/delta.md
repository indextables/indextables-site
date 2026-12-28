---
title: Delta companions
description: Build a companion over a Delta table by path or by name, with incremental sync, deletion vectors and column mapping.
sidebar: { order: 3 }
lid:
  reviewed: aa00f0b
  fingerprint: 435e74fe98f6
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

Name every column whose words you want to search in `INDEXING MODES` at the first build. The safest place for the companion is a folder of its own, outside the Delta table. Inside the table's directory, the first folder must have a name that starts with `_`, as here: Delta's `VACUUM` would delete the files of any other.

## By name

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 'main.logs.events'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/indexes/events';
```

A name is resolved to a location, and to credentials for it, through Unity Catalog, so the [Unity Catalog credential provider](/guides/catalogs/unity-catalog/) must be configured. This is how a companion is built over a governed table without static keys. For a Delta table in any other catalog, such as a Hive Metastore, give its path.

For Delta, `CATALOG` is only the first part of that name. `'logs.events' CATALOG 'main'` and `'main.logs.events'` mean the same table; giving both the three-part name and `CATALOG` is refused. A path needs neither; `CATALOG` then has no effect, and a warning says so. The companion remembers the catalog.

## Keeping it current

Run the same command again. The companion remembers the Delta version it last covered, its *watermark*, and uses the commits since then to find what changed. It can re-index unchanged source files if they were grouped in the same index file as a changed or removed file.

It reconciles against the whole table instead when the gap is larger than `companion.sync.maxIncrementalCommits`, or when Delta's log cleanup has removed a commit it needs. To apply again the changes made after an earlier version:

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  FROM VERSION 1200
  AT LOCATION 's3://my-bucket/events/_indextables';
```

`FROM VERSION` is only for a companion that exists, and the version must not be later than its last sync. A first build refuses the clause.

See [keep a companion in sync](/guides/companions/sync/) for scheduling, streaming and failure behavior.

## Deletes and updates

Once synced, the companion excludes rows covered by Delta deletion vectors. [Row-level deletes](/guides/companions/deletes/) describes the two ways this is done. To write rows and update the companion in one step, see [dual writes](/guides/companions/dual-write/).

## Column mapping

Tables with column mapping in `name` or `id` mode are supported. Columns are indexed and queried under their logical names. Renaming a column after the companion was built makes the next sync fail, and the companion must be [rebuilt](/guides/companions/sync/#when-a-rebuild-is-needed). 

**Fields inside a struct** keep their physical names in the index. A field whose physical name differs from its logical one, as after a rename and for every field in `id` mode, is read correctly, with these limits:

- An ordinary filter on it works, and Spark checks it.
- An `indexquery` that names it is refused, and says to use an ordinary filter.
- An aggregate over it is refused, until you [allow Spark to compute it](/guides/query/aggregates/#when-an-aggregate-cannot-be-pushed).
- A companion that recorded no verified mapping refuses to read a struct column. Run the `BUILD` command again, with `WHERE ALL` if the companion has a condition.

## What is refused

A sync fails with `IndexTablesUnsupportedException`, naming the cause, when the source:

- needs a Delta reader version above 3;
- uses a reader feature other than `columnMapping`, `timestampNtz`, `v2Checkpoint`, `vacuumProtocolCheck`, `deletionVectors` and the Variant features. For example, a table with Delta's type widening enabled is refused;
- uses a column-mapping mode other than `none`, `name` or `id`;
- has a `timestamp_ntz` partition column;
- uses catalog-managed or coordinated commits.

A sync also fails before committing anything if the source's table identity changed, or if its version is behind the companion's watermark. Both mean the path now holds a different table.

A `variant` column must be excluded with `EXCLUDE COLUMNS` on the first build.
