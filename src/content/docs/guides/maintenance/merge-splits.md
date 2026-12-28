---
title: Merge small index files
description: MERGE SPLITS combines small splits into larger ones so queries open fewer files.
sidebar: { order: 2 }
lid:
  reviewed: aa00f0b
  fingerprint: ba127be4d1e5
  class: derived
  cites: [SPARK-MNT-MRG, SPARK-WR-MOW, CORE-BLD-MRG, SPARK-OPS-DMJ, CORE-BLD-MRG-014]
  docs: [high-level-design.md#Wire compatibility at the latest format, spark/maintenance/maintenance-design.md#MERGE SPLITS]
engine: [spark]
---

Each write adds at least one index file, a *split*, per partition and task. Many small writes leave many small splits, and a query has to open each one that might match. Merging combines them.

```sql
MERGE SPLITS logs.events;

MERGE SPLITS logs.events
  WHERE day >= DATE '2026-11-01'
  TARGET SIZE 2G
  MAX DEST SPLITS 50;
```

## Syntax

```text
MERGE SPLITS <table>
  [WHERE <partition predicate>]
  [TARGET SIZE <size>]
  [MAX DEST SPLITS <n>]
  [MAX SOURCE SPLITS PER MERGE <n>]
```

| Clause | Meaning |
|---|---|
| `WHERE` | Merge only these partitions. See [conditions on partitions](/guides/maintenance/overview/#conditions-on-partitions) |
| `TARGET SIZE` | The size merged splits aim for: bytes, or a number followed by `M` or `G`; at least `1M`. A split that has nearly half of it already is left as it is |
| `MAX DEST SPLITS` | Stop after producing this many merged splits. Use it to bound one run |
| `MAX SOURCE SPLITS PER MERGE` | The most splits combined into one |

Clauses must appear in this order. `PRECOMMIT`, which 0.5.x accepted, is refused.

## What it does

- Splits are merged **within a partition**, never across partitions.
- Each merge replaces its source splits with the merged one in a commit. Readers see either the old set or the new set, never a mixture. One run can make several commits.
- A merge changes no rows, and nothing is re-delivered to streaming readers.
- The replaced files stay on storage until [`PURGE`](/guides/maintenance/purge/) removes them. So do files that a merge left when it was interrupted. On a local folder a purge deletes nothing.
- A merge that conflicts with a concurrent change to the same splits fails its conflict check and can be run again.

Merging works on standalone tables and on companions. If 0.5.5 clusters still use the table, see [running both versions](/guides/migrate/from-0-5/#running-both-versions-against-the-same-tables).

## What it returns

One row: `table_path`, `metrics`, `temp_directory_path` and `heap_size_bytes`. The results are fields of `metrics`:

| Field | Meaning |
|---|---|
| `status` | See below |
| `merged_files`, `merge_groups` | Splits that were replaced, and merged splits that replaced them |
| `original_size_bytes`, `merged_size_bytes` | Size before and after |
| `skipped_files` | Splits that could not be merged. They stay in the table |
| `deferred_groups` | Groups left for a later run |
| `message` | The same counts as text, or the reason nothing was done |

| `metrics.status` | Meaning |
|---|---|
| `success` | Splits were merged, and nothing was left out |
| `no_action` | Nothing to merge |
| `completed_with_skips` | The run finished, but some splits could not be merged |
| `partial` | The run stopped at `MAX DEST SPLITS` or `merge.maxGroupsPerRun` and left groups out. `deferred_groups` says how many. Run the command again |

In a program, read the fields from the struct:

```python
row = spark.sql("MERGE SPLITS logs.events").first()
print(row["metrics"]["status"], row["metrics"]["merged_files"])
```

A run that fails raises an error instead of returning a row. Merges committed before the failure stay.

If the driver stops while a merge runs, merged files that no commit names can stay in the table's folder. Queries never read them. A later [purge](/guides/maintenance/purge/) removes them once they are older than its retention.

Each merge reserves the memory it needs before it starts: an estimate from its inputs, and never more than `merge.heapSize`. The merge uses some memory beyond that heap. If the error says that a reservation for the merge writer heap was denied, give Spark [more memory](/guides/operations/memory-and-tuning/#a-task-runs-out-of-memory), or merge into smaller splits with `TARGET SIZE 500M`.

## Merge automatically after writes

Instead of scheduling `MERGE SPLITS`, let writes trigger it:

```python
spark.conf.set("spark.indextables.mergeOnWrite.enabled", "true")
```

After a successful write, small splits are merged in the background. A failed merge never fails the write. Settings are under `mergeOnWrite.*` in the [configuration reference](/reference/configuration/).

## Watching merges

```sql
DESCRIBE INDEXTABLES MERGE JOBS;
```

lists background merges and their state.

## How often

Merge the partitions that are still being written to, on a schedule that matches how often they are written. Partitions that no longer change need merging once.
