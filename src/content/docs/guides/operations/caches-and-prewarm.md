---
title: Caches and prewarm
description: What is cached and where, how to give executors a local disk cache, and how to fill it before queries arrive.
sidebar: { order: 1 }
lid:
  reviewed: 0b30cc4
  fingerprint: 4cccee0133a1
  class: derived
  cites: [CORE-CACHE-L1, CORE-CACHE-L2, CORE-CACHE-PRE, CORE-CACHE-PERS, SPARK-OPS-PRE, SPARK-OPS-PJOB, SPARK-OPS-FLUSH, SPARK-RD-PRE, CORE-LOG-CACHE, SPARK-CFG-CORE-017, SPARK-CFG-CORE-054, SPARK-CFG-CORE-056, SPARK-CFG-CORE-057, SPARK-CFG-CORE-058, SPARK-CFG-CORE-059, SPARK-CFG-SRC-016, SPARK-CFG-CORE-610, SPARK-CFG-CORE-611, SPARK-CFG-CORE-612, SPARK-CFG-CORE-613, SPARK-CFG-CORE-614, SPARK-CFG-CORE-007, SPARK-OPS-INV, CORE-PLC-REQ]
  docs: [core/cache/cache-design.md#L2 disk cache, core/cache/cache-design.md#Prewarm]
engine: [spark]
---

Index files live in object storage, which is slow to reach compared with local disk. A cache hit lets a query reuse bytes already on the machine.

## What is cached

| Cache | Holds | Where | Survives restart |
|---|---|---|---|
| Searchers | Opened index files, ready to query | Executor memory | No |
| Footers and metadata | The small parts needed to open an index file | Executor memory | No |
| Byte cache (L1) | Recently read ranges of index files | Executor memory | No |
| Disk cache (L2) | Ranges of index files | Executor local disk | Yes |
| Log state | The table's file list at a version | Driver and executor memory, spilling to disk | No |

See the [configuration reference](/reference/configuration/) for `cache.*` and `transaction.cache.*` settings.

Queries running at the same time on one executor can share a storage request when they need the same missing bytes.

## Give executors a disk cache

Choose fast local storage such as NVMe instance disks for cached ranges.

```text
spark.indextables.cache.disk.path=/data/indextables-cache
```

- **Queries need a disk cache.** An executor refuses queries and prewarms unless its disk cache is configured and started, or you turn it off with `cache.disk.enabled=false`. The error names both remedies. Writes, commits and maintenance run either way.
- **Give each Spark application a folder of its own.** A second application on the same machine with the same folder has its queries refused.
- Without `cache.disk.path`, a writable `/local_disk0` on the executor is used. If only the executors have that folder, and not the driver, set `cache.disk.path=/local_disk0` explicitly.
- Several executors on one host share one cache directory in slots: each process holds one slot, sized to its share of the directory's limit, and evicts and clears only inside it. `cache.disk.slots` sets the number of slots. If other live processes hold every slot, queries on the executor left without one are refused with an error naming the holders.
- Cluster drivers hold no disk cache and are exempt. In local mode the driver is the process that reads, so the rule applies to it.
- Set disk cache keys in `SparkConf` at application startup. A session change after the native library loads cannot reconfigure a process.

## Prewarm

Prewarming reads selected index components into the disk cache so later queries can reuse those ranges.

```sql
-- Warm a table
PREWARM INDEXTABLES CACHE logs.events;

-- Chosen components, fields and partitions
PREWARM INDEXTABLES CACHE logs.events
  FOR SEGMENTS (TERM, POSTINGS, FASTFIELD)
  ON FIELDS (message, service)
  WITH PERWORKER PARALLELISM OF 4
  WHERE day >= '2026-11-01';
```

```text
PREWARM INDEXTABLES CACHE <table>
  [FOR SEGMENTS (<component>, …)]
  [ON FIELDS (<field>, …)]
  [WITH PERWORKER PARALLELISM OF <n>]
  [WHERE <partition predicate>]
  [ASYNC MODE]
```

Clauses must appear in this order.

| Component | Warms | Needed for |
|---|---|---|
| `TERM` | The term dictionary | Any search or exact match |
| `POSTINGS` | Which rows contain each term | Any search or exact match |
| `POSITIONS` | Where each term stands in the text | Phrase searches |
| `FASTFIELD` | Fast data | Range filters, null tests and aggregates |
| `STORE` | Stored rows | Returning rows from a standalone table |
| `PARQUET_COLUMNS` | Column data in the source Parquet files | Returning rows from a companion |
| `PARQUET_FAST_FIELDS` | Fast data served from the source Parquet files | Range filters and aggregates on a companion |

Use `FOR SEGMENTS` to pick components explicitly. For read-time prewarm settings, see `prewarm.segments` in the [configuration reference](/reference/configuration/).

On a companion, `FASTFIELD` includes fast data that is served from Parquet. Column data for returning rows is loaded only when you name `PARQUET_COLUMNS`.

Each row of the result covers one executor or host. Its `status` is `success`, `partial`, `failed`, `no_splits` or `not_applicable`, and `message` gives the reason or a warning, for example that the loaded data exceeds the cache's size limit. An unknown field name fails the statement, unless `prewarm.failOnMissingField` is `false`. A prewarm on read skips unknown fields with a warning.

Where the disk cache is turned off, prewarm reports `not_applicable` instead of doing work that would be thrown away.

### In the background

```sql
PREWARM INDEXTABLES CACHE logs.events FOR SEGMENTS (TERM, STORE) ASYNC MODE;
-- returns a job_id

DESCRIBE INDEXTABLES PREWARM JOBS;

WAIT FOR INDEXTABLES PREWARM JOBS logs.events TIMEOUT 600;
WAIT FOR INDEXTABLES PREWARM JOBS JOB '<job_id>' TIMEOUT 600;
```

`WAIT` returns when the jobs finish or the timeout, in seconds, passes. A timeout leaves the job running. Only a limited number of background prewarms run at once, set by `prewarm.async.maxConcurrent`; starting one more fails.

### On first read

A read can start a prewarm of its table in the background:

```python
spark.conf.set("spark.indextables.prewarm.enabled", "true")
```

`prewarm.segments`, `prewarm.fields` and `prewarm.partitionFilter` choose what is warmed, and `prewarm.catchUpNewHosts` warms executors that join later.

## Inspect and clear

```sql
DESCRIBE INDEXTABLES DISK CACHE;                         -- the disk cache on each executor
FLUSH INDEXTABLES SEARCHER CACHE;                        -- drop opened searchers
FLUSH INDEXTABLES DISK CACHE;                            -- empty the disk cache
INVALIDATE INDEXTABLES TRANSACTION LOG CACHE FOR logs.events;
```

These commands reach the driver and every live executor, and report a row for each. An executor that could not be reached is reported as such; a command that changes state fails if any target was not reached.

The disk cache holds immutable data. What a process knows of a table's log is kept apart. A new read looks for new commits first, unless you set `transaction.cache.ttl.ms` above zero. Run `INVALIDATE` after [another program replaced the table or shortened its history](/concepts/concurrency/#when-another-program-replaces-a-table). None of these commands drops rows that Spark has [cached itself](/concepts/concurrency/#rows-that-spark-has-cached).

## Log-state memory

The driver and executors keep the table's file list in memory, bounded by `transaction.cache.memory.maxSize`, and spill to local disk beyond that. The spill is private to each process and removed at shutdown. A spill failure never makes a query wrong; it is counted.
