---
title: Iceberg companions
description: Build a companion over an Iceberg table in a REST, Glue or Hive Metastore catalog, with incremental sync and row-level deletes.
sidebar: { order: 4 }
lid:
  reviewed: aa00f0b
  fingerprint: b3496edcb166
  class: derived
  cites: [SPARK-SYNC-ICE, SPARK-SYNC-INC, SPARK-SYNC-WM, SPARK-SYNC-DEL, SPARK-SYNC-PART, CORE-SRD-ICE, CORE-SRD-DEL, CORE-SRD-PART]
engine: [spark]
---

```sql
BUILD INDEXTABLES COMPANION FOR ICEBERG 'analytics.events'
  CATALOG 'prod' TYPE 'rest'
  WAREHOUSE 's3://my-bucket/warehouse'
  INDEXING MODES ('message':'text')
  AT LOCATION 's3://my-bucket/indexes/events';
```

The source is named as `namespace.table`. Put a name that contains a dot in backquotes. `INDEXING MODES` names the columns whose words you want to search. The catalog it lives in is given on the command or in configuration.

## Catalogs

| `TYPE` | Catalog | Tested |
|---|---|---|
| `rest` | Iceberg REST catalog, including Unity Catalog's Iceberg endpoint | End to end |
| `glue` | AWS Glue | Catalog construction only |
| `hms` | Hive Metastore | Catalog construction only |

The command's `CATALOG`, `TYPE` and `WAREHOUSE` clauses win over the values the companion stored at its first build, and those win over these session settings:

| Key (`spark.indextables.iceberg.`) | Meaning |
|---|---|
| `catalogType` | `rest`, `glue` or `hms` |
| `uri` | Catalog endpoint |
| `warehouse` | Warehouse location or name |
| `token` | Bearer token for a REST catalog |
| `credential` | OAuth client credential for a REST catalog |
| `s3Endpoint`, `s3PathStyleAccess` | For S3-compatible storage |

Full examples for each catalog are in [catalog sources for companions](/guides/catalogs/catalog-sources/).

## Credentials

The catalog can issue credentials for the table's metadata. Data files are read with the source credentials you configure. See [which credentials are used](/guides/catalogs/catalog-sources/#credentials).

## Keeping it current

Run the same command again. The companion remembers the snapshot it last covered and applies only the changes since. It reconciles against the whole table instead when that snapshot has expired, or when either of the two snapshots has more manifests that the other lacks than `companion.sync.iceberg.maxIncrementalManifests` allows.

Run an explicit sync after a supported schema change such as adding a top-level column. It can record the change even when the snapshot stays the same, so the companion is ready for the next dual write.

```sql
BUILD INDEXTABLES COMPANION FOR ICEBERG 'analytics.events'
  CATALOG 'prod' TYPE 'rest'
  FROM SNAPSHOT 8123456789012345678
  AT LOCATION 's3://my-bucket/indexes/events';
```

`FROM SNAPSHOT` means "apply only the changes after this snapshot". It is only for a companion that exists, and must name the snapshot of its last sync or an ancestor of it: a later one would skip changes and is refused. Once the snapshot of the last sync has expired, leave the clause out, or sync with `FULL`. It is not time travel: the sync targets the current snapshot.

To write rows and update the companion in one step, see [dual writes](/guides/companions/dual-write/).

## Deletes

A sync applies position deletes, equality deletes and Iceberg v3 deletion vectors. Later deletes become visible after another sync. See [row-level deletes](/guides/companions/deletes/).

## Partitioning

Only identity partition fields become partition columns of the companion. A table partitioned only by transforms, such as `days(ts)`, is indexed as unpartitioned; queries still work, and time filters are answered by the index and file statistics.

A partition spec that evolved is supported as long as the live files' specs share the same identity columns. Otherwise the build or sync is refused with `different identity partition columns`, for example when unpartitioned files lie beside files partitioned by a column. Rewrite the older files with `rewrite_data_files`, then run the command again.

## Fields inside a struct

Older data files can still hold a field of a struct under its former name.

Check the [name mapping](#files-without-iceberg-field-ids) before rewriting imported files.

| What happened to the field | What you see | Do this |
|---|---|---|
| Renamed, or dropped and added again | `BUILD INDEXTABLES COMPANION` fails and names the column and the field. Excluding the column does not help | Rewrite the files with Iceberg's `rewrite_data_files` and `rewrite-all`, then build the companion again |
| Added | The build succeeds, but queries of the struct are refused | The same |

## Files without Iceberg field IDs

Files imported through `add_files`, `migrate` or `snapshot` may lack Iceberg field IDs. Iceberg then finds a column by its name, through the table property `schema.name-mapping.default`. Without that property it goes by position: it can read another column than the name says, and shows every member of a struct as `NULL`.

**Look at the property and at the values in the source before you rewrite such files.** Rewriting stores what Iceberg reads at that moment, wrong values and `NULL`s included, for good.

| What you see | When | Do this |
|---|---|---|
| The build or sync is refused: a file `holds no field ids`, and Iceberg reads a column as another one, or as none | The table lacks the property, or a member of a struct was renamed, or a name was used again | If the names in the files are right and the property is missing, set it first, and check that Iceberg shows the values. If it is there, rewrite the files with `rewrite_data_files` and `rewrite-all`. Then build again |
| The sync is refused: a name `belonged to field id` … and now belongs to another one | After the build, a column or member took a name that another one had before | Build a new companion at a new location. If that is refused too, see the row above |
| The build or sync is refused and names a file with equality deletes | Equality deletes apply to a file without field IDs | Rewrite the files, then build or sync again |
| A column shows the values of another one, without an error | The property gives one old name to two columns | Correct the property, then build a new companion at a new location |
| The column added last is `NULL`, and filters on it miss rows, without an error | There is no property, and a file has more columns than the table had when the file was imported | Rewrite the files before you add a column. If it happened, rewrite them and build a new companion at a new location |

## Limits

- **A companion that 0.5.x built is refused.** [Build it again](/guides/migrate/from-0-5/#companions) at a new location.
- **Times without a time zone are read as UTC.** `12:00` in the source shows as `14:00` in a session that is two hours ahead of UTC. Set `spark.sql.session.timeZone` to `UTC` to see and filter the source's own values.
- **No time travel.** A companion of an older snapshot is not offered.
- **Parquet data files only.** A live data file in another format fails the sync, naming the file.
- **Parquet delete files only.** An applicable Avro or ORC delete file fails the sync, naming the file.
- A sync can refuse files without Iceberg field IDs, for example when equality deletes apply to them. Check the [name mapping and source values](#files-without-iceberg-field-ids) before rewriting.
- A table of format version 3 that still has a snapshot from the time of version 1 cannot be synced; the error names `TableMetadataEnum`. Remove old snapshots with `expire_snapshots`.
- A `variant` data column must be excluded with `EXCLUDE COLUMNS`; a `variant` partition column fails.
- Very large table metadata is bounded by `iceberg.maxMetadataBytes`.
- Tables whose equality deletes change often, as with change-data-capture writers, cause older files to be re-indexed on most syncs. Compact the table before the sync.
