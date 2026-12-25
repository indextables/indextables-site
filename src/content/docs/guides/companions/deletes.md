---
title: Row-level deletes
description: How Delta deletion vectors and Iceberg position deletes, equality deletes and deletion vectors are honoured, at read time or at build time.
sidebar: { order: 6 }
lid:
  reviewed: 0b30cc4
  fingerprint: 19749493397c
  class: derived
  cites: [SPARK-SYNC-DEL, CORE-SRD-DEL, CORE-CF-DEL, SPARK-SYNC-META-1223, CORE-TF-PROT, SPARK-SYNC-DW-010, CORE-DW-TGT]
  docs: [high-level-design.md#Wire compatibility at the latest format, spark/companion-sync/reconcile/reconcile-design.md#Source deletes]
engine: [spark]
---

Delta and Iceberg can delete rows without rewriting a data file, by recording which rows of the file are deleted. A companion honours those records. Both modes exclude rows covered by the deletes applied at sync.

## Two modes

The setting is `spark.indextables.companion.deletes.readTime`. A change of mode applies across all live splits, including those outside a sync predicate. Run the sync to completion before using the companion for dual writes.

| | Read-time | Build-time |
|---|---|---|
| Deleted rows in the index | Present, filtered out when reading | Never indexed |
| A new delete in the source | Recorded at the next sync, usually without re-indexing | The affected file is re-indexed at the next sync |
| Best for | Sources with frequent deletes | Sources with rare deletes, or where the smallest index matters |

**Read-time.** Each index file records the delete information of the source files it covers, and reads apply it. When a later sync finds more rows deleted, it records the new information without rebuilding the index. If a row that was already deleted when the file was indexed comes back, the affected files are re-indexed.

**Build-time.** Deleted rows are left out when indexing, and the count is recorded. When a file's deletes change, the file is re-indexed. A file whose rows are all deleted is not indexed at all.

## By source

| Source delete | Handling |
|---|---|
| Delta deletion vectors | Either mode |
| Iceberg position-delete files (Parquet) | Either mode |
| Iceberg deletion vectors (format v3, Puffin) | Either mode |
| Iceberg equality-delete files (Parquet) | Always applied at build time |
| Iceberg delete files in Avro or ORC | Not supported: the sync fails, naming the file |

Because equality deletes are applied when indexing, a source whose equality deletes change often causes its older files to be re-indexed on most syncs.

## Between syncs

A delete made in the source after the last sync is not yet known to the companion: the rows still appear. Sync to pick it up. Read-time mode applies the delete information recorded at the last sync. For a Delta source, a read can also [take in later changes](/guides/companions/unsynced-rows/), deletes included.

## Compatibility with 0.5.5

Read-time delete records require a newer protocol. A companion created for dual writes starts at protocol 5 for both reading and writing, even before its first split. Avoid filtered counts from 0.5.5 on companions with recorded deletes. They can include deleted rows. See [Migrate from 0.5.x](/guides/migrate/from-0-5/).
