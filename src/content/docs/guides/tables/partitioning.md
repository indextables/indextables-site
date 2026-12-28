---
title: Partitioning and pruning
description: How partition columns work, what gets skipped at query time, and how to choose partition columns.
sidebar: { order: 3 }
lid:
  reviewed: aa00f0b
  fingerprint: 20d19b358fe6
  class: derived
  cites: [CORE-PE-LAYOUT, CORE-PE-VAL, CORE-LOG-PRUNE, CORE-LOG-SKIP, SPARK-RD-PART, DF-AD-PART, SPARK-WR-SORT, SPARK-WR-VAL, CORE-BLD-PART, CORE-SCAN, SPARK-RD-IQ, SPARK-MNT-GEN]
engine: [spark, datafusion]
---

A query skips work at three levels, from coarsest to finest:

| Level | What is skipped | Based on |
|---|---|---|
| Partition pruning | Every file of a partition that cannot match | Partition values recorded in the transaction log |
| Data skipping | Individual files that cannot match | Per-file min/max bounds for supported top-level columns |
| Index lookup | Rows that do not match, inside the remaining files | The index |

The first two need no index file: the transaction log has the values. For a very large table, Spark tasks do this work instead of the driver. A query whose filter keeps few of the files then starts tasks for those files only; one with a `LIMIT` still starts tasks for the whole table.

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

A partition column can be a string, a number, a Boolean, a date, a timestamp or a decimal. Others, such as binary or a timestamp without time zone, are refused, and so is a string with a collation such as `UTF8_LCASE` on Spark 4.2.

## Sorting a partitioned write

In sorted mode Spark orders each task's rows by the partition columns. The writer can close a partition as soon as its rows end. With optimized write disabled, that ordering needs no shuffle. Enabling `spark.indextables.write.fanout.enabled` lets a task write several partitions without requiring that order. See [configuration](/reference/configuration/).

## What partition columns are

Partition columns are not stored in the index. Each file belongs to exactly one combination of partition values, recorded in the transaction log and in the file's path. You can still select and filter on them like any column.

This means:

- The planner can eliminate entire partitions before reading rows.
- A partition column cannot be the target of `indexquery`.
- Maintenance commands take `WHERE` predicates on partition columns only.

## Choosing partition columns

- **Partition by what almost every query filters on**, usually a date.
- **Keep the number of partitions modest.** Each partition holds its own files; thousands of tiny partitions mean many small files. Daily partitions are usually better than hourly.
- **Do not partition by a high-cardinality ID.** The index already finds the rows of an ID.

## Data skipping

A file's table-log entry can carry minimum and maximum values for supported top-level columns. When a file carries those bounds, a filter such as `ts >= TIMESTAMP '2026-11-01 00:00:00'` skips files whose maximum is earlier. Skipping works best when files hold narrow ranges, which appending in time order gives you naturally.

## In DataFusion

The adapter prunes the same way. It does so while planning, or, in [unit listing mode](/guides/datafusion/adapter/#listing-modes), in each partition while the query runs.
