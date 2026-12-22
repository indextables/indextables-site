---
title: Inspect tables and the cluster
description: DESCRIBE commands for a table's log, state and index sizes, and for storage, environment and jobs across the cluster.
sidebar: { order: 2 }
lid:
  reviewed: 59220b4
  fingerprint: a103c0c2be5d
  class: derived
  cites: [SPARK-OPS-DTL, SPARK-OPS-DST, SPARK-OPS-DCS, SPARK-OPS-DDC, SPARK-OPS-DSS, SPARK-OPS-DENV, SPARK-OPS-DMJ, SPARK-OPS-EXEC, SPARK-OPS-STATUS, SPARK-OPS-ROOT, SPARK-SYNC-META-016, SPARK-SYNC-META-017, SPARK-SYNC-META-018, SPARK-SYNC-META-019]
engine: [spark]
---

## A table

```sql
-- The latest checkpoint's files and every later action, one row each
DESCRIBE INDEXTABLES TRANSACTION LOG logs.events;
-- Every version file still in the log, without the checkpoint
DESCRIBE INDEXTABLES TRANSACTION LOG logs.events INCLUDE ALL;

-- The latest checkpoint: its version, file count, size and whether it needs compaction
DESCRIBE INDEXTABLES STATE logs.events;

-- What takes the space inside the index, by component and field
DESCRIBE INDEXTABLES COMPONENT SIZES logs.events WHERE day = '2026-11-01';
```

These are the columns people act on:

| Command | Columns |
|---|---|
| `STATE` | `version`, `num_files`, `total_bytes`, `num_tombstones`, `needs_compaction`, `status` |
| `COMPONENT SIZES` | `split_path`, `partition_values`, `component_type`, `field_name`, `size_bytes` |
| `MERGE JOBS` | `job_id`, `table_path`, `status`, `progress_pct`, `duration_ms`, `error_message` |
| `DISK CACHE` | `executor_id`, `host`, `enabled`, `total_bytes`, `max_bytes`, `usage_percent`, `status` |

`STATE` describes the newest checkpoint, not later commits. A table that has not been checkpointed yet reports `no_state` with zero counts. To count the current rows, use `SELECT count(*)`.

`COMPONENT SIZES` is the tool for index-size questions: it breaks the index down by component and field, so you can see which column to index differently.

## The cluster

```sql
DESCRIBE INDEXTABLES DISK CACHE;       -- the disk cache on each executor
DESCRIBE INDEXTABLES STORAGE STATS;    -- requests and bytes read for queries and prewarm, per process
DESCRIBE INDEXTABLES ENVIRONMENT;      -- configuration, native library version and memory, per process
DESCRIBE INDEXTABLES MERGE JOBS;       -- background merges after writes
DESCRIBE INDEXTABLES PREWARM JOBS;     -- background prewarms
```

Cluster-wide commands report one row per process: the driver first, then executors by ID, each with its host. In local mode the driver and executor are one process and are counted once.

The driver confirms that each executor answered. An executor that did not answer within `operations.fanout.timeoutSeconds` appears as an explicit `unreachable` row; it is never silently left out.

## Reading results from a program

Read these results with `collect()`. In this version `show()` [fails on some commands](/guides/operations/troubleshooting/#known-defects).

Most commands return a `status` with fixed lower-case values such as `ok`, `success`, `no_action`, `dry_run` and `unreachable`, and put any explanation in a separate `message`. `MERGE SPLITS` and `PURGE` return theirs inside the `metrics` column, as `metrics.status`. Credentials in the output are shown as `***REDACTED***`. Automation should test `status`, not parse `message`.

## Copies of a companion's source

`DESCRIBE INDEXTABLES TABLE ROOTS AT logs.events_idx` lists the registered copies of a companion's source table. See [read from a copy of the source](/guides/companions/overview/#read-from-a-copy-of-the-source).

## Profiling

The aggregate profiler and per-query traces are described under [profiling and traces](/guides/operations/profiling/).
