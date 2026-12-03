---
title: Caches and prewarm
description: What is cached and where, how to give executors a local disk cache, and how to fill it before queries arrive.
sidebar: { order: 1 }
status: changing
lid:
  reviewed: 3a81288
  fingerprint: cb52339008a1
  class: derived
  cites: [CORE-CACHE-L1, CORE-CACHE-L2, CORE-CACHE-PRE, CORE-CACHE-PERS, SPARK-OPS-PRE, SPARK-OPS-PJOB, SPARK-OPS-FLUSH, SPARK-RD-PRE, CORE-LOG-CACHE]
  docs: [core/cache/cache-design.md#L2 disk cache, core/cache/cache-design.md#Prewarm]
engine: [spark]
---

This page describes settled cache concepts and prewarm commands. Cache placement, sharing and sizing are still changing upstream; consult the generated [configuration reference](/reference/configuration/) for the current process-scoped settings.

## What is cached

| Cache | Holds | Where | Survives restart |
|---|---|---|---|
| Searchers | Opened index files, ready to query | Executor memory | No |
| Footers and metadata | The small parts needed to open an index file | Executor memory | No |
| Byte cache (L1) | Recently read ranges of index files | Executor memory | No |
| Disk cache (L2) | Ranges of index files | Executor local disk | Yes |
| Log state | The table's file list at a version | Driver and executor memory, spilling to disk | No |

Cache sizing and disk-cache ownership are being reworked upstream. This page does not assume a particular default path, cache-sharing arrangement or slot layout.

## Give executors a disk cache

The disk cache stores index-file ranges on executor-local storage.

```text
spark.indextables.cache.disk.path=<executor-local-cache-root>
```

Cache settings are process-scoped, not per-query options. Their source and the effect of later differing values are listed in the [configuration reference](/reference/configuration/).

## Prewarm

Prewarming reads selected parts of a table's index files into the cache before queries that need them.

```sql
-- Everything needed for term lookups on all fields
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
| `FASTFIELD` | Fast data | Range filters and aggregates |
| `STORE` | Stored rows | Returning rows from a standalone table |

Without `FOR SEGMENTS`, `TERM` and `POSTINGS` are warmed.

On a companion, prewarm warms the index components and the matching ranges of the source Parquet files. `FASTFIELD` includes fast data that is served from Parquet.

When no disk cache applies, prewarm reports `not_applicable` instead of doing work that would be thrown away.

### In the background

```sql
PREWARM INDEXTABLES CACHE logs.events FOR SEGMENTS (TERM, STORE) ASYNC MODE;
-- returns a job_id

DESCRIBE INDEXTABLES PREWARM JOBS;

WAIT FOR INDEXTABLES PREWARM JOBS logs.events TIMEOUT 600;
WAIT FOR INDEXTABLES PREWARM JOBS JOB '<job_id>' TIMEOUT 600;
```

`WAIT` returns when the jobs finish or the timeout, in seconds, passes. A timeout leaves the job running.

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

You should rarely need to flush. Index files are immutable and cached by identity, so a cache never serves stale data for a table that changed.

## Transaction-log state

The transaction-log state cache has separate settings and behavior from the searcher and disk caches. Its sizing and storage behavior are still changing upstream; see the [configuration reference](/reference/configuration/).
