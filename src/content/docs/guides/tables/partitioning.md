---
title: Partitioning and pruning
description: How partition columns work, what gets skipped at query time, and how to choose partition columns.
sidebar: { order: 3 }
lid:
  reviewed: 3a81288
  fingerprint: dffa192cd2f1
  class: derived
  cites: [CORE-PE-LAYOUT, CORE-PE-VAL, CORE-LOG-PRUNE, CORE-LOG-SKIP, SPARK-RD-PART, DF-AD-PART]
  engine: [spark, datafusion]
status: changing
---

The planner can use partition values, per-file bounds and the index to reduce work. Predicate support and exactness reporting for some pruning forms are still changing upstream.

| Level | What may be ruled out | Based on |
|---|---|---|
| Partition pruning | Partitions ruled out by supported partition predicates | Partition values recorded in the transaction log |
| Data skipping | Files ruled out by supported per-file bounds | Bounds available for the file and column |
| Index lookup | Candidates within remaining files | Indexed fields and supported query forms |

The first two happen while planning, without opening an index file.

## Declare partitions when you write

```python
df.write.format("indextables").partitionBy("day", "region").mode("append").save(root)
```

```sql
CREATE TABLE logs.events (ts TIMESTAMP, day DATE, region STRING, message STRING)
USING indextables
PARTITIONED BY (day, region)
LOCATION 's3://my-bucket/events';
```

Partition columns are fixed by the first write. Changing them needs a full overwrite with `overwriteSchema=true`.

## What partition columns are

Partition columns are not stored in the index. Each file belongs to exactly one combination of partition values, recorded in the transaction log and in the file's path. You can still select and filter on them like any column.

This means:

- Partition values can be selected and filtered like other table columns.
- A partition column cannot be the target of `indexquery`.
- Maintenance commands take `WHERE` predicates on partition columns only.

## Choosing partition columns

Choose partition columns from fields your queries commonly filter. There is no universal date granularity or partition count.

## Data skipping

When usable per-file bounds are available, a predicate outside a file's range can rule that file out. For example, a timestamp predicate can rule out a file whose recorded maximum is earlier than the requested lower bound.

## In DataFusion

The adapter prunes the same way: partition and file statistics are applied before DataFusion partitions are planned.
