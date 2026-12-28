---
title: Clustering
description: Group source files by column values when building or syncing a companion.
sidebar: { order: 7 }
status: changing
lid:
  reviewed: aa00f0b
  fingerprint: 775b53d1eaef
  class: authored
  cites: [SPARK-SYNC-CMD-3501, SPARK-SYNC-VAL-3501, SPARK-SYNC-VAL-3502, SPARK-SYNC-PLAN-3501, SPARK-SYNC-PLAN-3504, SPARK-SYNC-DIFF-3501, SPARK-SYNC-META-3501, SPARK-CAT-DDL-021, SPARK-WR-SORT, CORE-LOG-CLU, SPARK-SYNC-CFG-3501]
  docs: [spark/companion-sync/execution/execution-design.md#Clustering key]
engine: [spark]
---

On a large unpartitioned source, grouping files with nearby values lets a range filter rule out more index files. Use `CLUSTERED BY` on a [companion build or sync](/guides/companions/overview/).

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 's3://my-bucket/events'
  CLUSTERED BY ('event_time')
  AT LOCATION 's3://my-bucket/indexes/events';
```

- Name one to four distinct, quoted, top-level columns. Each must be indexed and support file statistics. Partition columns and strings indexed as `ip` or `json` are ineligible.
- Use `CLUSTERED BY SOURCE` to clear the explicit choice and follow the source's declared clustering, or `CLUSTERED BY NONE` to disable clustering. If the source has no eligible declared key and `companion.clustering.inferKey` is enabled, sync can reuse an eligible recorded key or infer one from file statistics. See [configuration](/reference/configuration/).
- Changing the key affects grouping for newly indexed files. The change alone does not rebuild existing splits.

This clause is for companions. Standalone clustering is deferred. For a partitioned standalone table, see [sorting within a write task](/guides/tables/partitioning/).
