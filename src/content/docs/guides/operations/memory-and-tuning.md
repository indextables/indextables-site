---
title: Memory, disk and tuning
description: Where IndexTables uses memory and local disk, what to change when a task runs out, and how to find out why a query is slow.
sidebar: { order: 5 }
lid:
  reviewed: aa00f0b
  fingerprint: 90699a1032f3
  class: derived
  cites: [SPARK-MEM, SPARK-CFG-CORE, SPARK-CFG-NB, CORE-CACHE-L1, CORE-CACHE-L2, SPARK-WR-OPT, SPARK-WR-MOW, SPARK-RD-MET, SPARK-RD-PART, SPARK-OPS-DSS, SPARK-OPS-DCS]
  docs: [spark/memory/memory-design.md#Problem]
engine: [spark]
---

IndexTables sets its own sizes from the executors you have. Change a setting when you see one of the problems below, and one at a time. Defaults are in the [configuration reference](/reference/configuration/).

## Where memory goes

IndexTables does its work in native memory, outside the Java heap.

| Used for | Counted against | Settings |
|---|---|---|
| The working memory of a task: searching, aggregating, building and merging index files | The task's share of Spark's execution memory | `spark.executor.memory`, `spark.executor.cores`; or `spark.memory.offHeap.enabled` and `spark.memory.offHeap.size` |
| Caches that live as long as the executor | `native.memory.executorBudget`, when you set it | `cache.maxSize`, `transaction.cache.memory.maxSize` |
| Table state on the driver | The driver process, outside its heap | `transaction.cache.memory.maxSize` |

Two results of this:

- **A container needs room outside the heap.** On YARN and Kubernetes, raise `spark.executor.memoryOverhead` to cover the caches, and `spark.driver.memoryOverhead` if the driver plans queries on tables with very many files.
- **Tasks share.** More cores for each executor means less memory for each task.

Memory accounting cannot be turned off. When Spark refuses more memory, an operation goes on with less where it can, for example with more and smaller parts of an index file. Where it cannot, it fails with an error that names the reservation.

## A task runs out of memory

The message says what asked, and how much it could have had:

```text
the memory reservation of category merge was denied: 1073741824 bytes requested, 670204831 bytes could be granted
```

1. Give each task more: raise `spark.executor.memory`, or lower `spark.executor.cores`.
2. If the error comes from a **write** into many partitions, leave `write.fanout.enabled` off, so that a task has one partition open at a time. With it on, each open partition takes 16 MiB or more, and a task that needs more than `write.maxOpenPartitionWriters` fails.
3. If it comes from a **merge**, merge into smaller files with `TARGET SIZE 500M`, or lower `merge.heapSize`. That setting limits the writer's heap, not all the memory of a merge.
4. If your code holds a **result open without reading it**, read it to the end or close it. An open scan keeps the memory it has.
5. If it comes from an **aggregate** with very many groups, filter first or group by fewer columns.
6. If it comes from a **filter such as `LIKE '%a%b'`** on a long text column of a companion, or from returning that column for most rows, the reason is often large row groups in the source's Parquet files, such as Spark's default of 128 MiB. Search with `indexquery` instead, which reads only the rows it finds, or run fewer tasks at once on each executor. The product's [list of limits](https://github.com/indextables/indextables/blob/v0.7.0-alpha.1/docs/alpha.md#companions) says how much memory such a task took in tests.
7. If it says `the executor-level budget of … bytes is exhausted`, the caches have filled `native.memory.executorBudget`, and queries are refused until `FLUSH INDEXTABLES SEARCHER CACHE` empties them. Leave the setting out, or give `8g` or more when the application starts.

`indexWriter.heapSize` and `companion.writerHeapSize` do the same for writes and for companion builds. A larger value needs more memory for each task, not less.

**Very long texts.** A row with a very long value in a `text` column needs many times the length of the text for as long as it is indexed. A write then goes on also when Spark refuses, and uses more memory than Spark counts for it.

## Local disk

| Directory | Holds | Setting |
|---|---|---|
| Disk cache | Parts of index files, kept across restarts | `cache.disk.path`, `cache.disk.maxSize` |
| Table state | What does not fit in memory; removed when the process ends | `transaction.cache.disk.path`, `transaction.cache.disk.maxSize` |
| Working files | Index files being built or merged | `indexWriter.tempDirectoryPath`, `merge.tempDirectoryPath` |

Use a fast local disk. Do not use a network drive or a file system in memory. If the disk for working files fills up, set `indexWriter.tempDirectoryPath` for writes and companion builds and `merge.tempDirectoryPath` for merges; one does not replace the other. Keep space free for working files: an index file is complete on disk before it is uploaded. Executors on one host share the disk cache directory; `cache.disk.slots` says how many can.

## A query is slow

Ask these questions in order.

1. **How many files does it read?** Look at the IndexTables scan in the Spark UI: `partitionPrunedFiles` and `dataSkippedFiles` count files ruled out before reading, and `resultFiles` counts what is left. If nearly every file is left, add a filter on a partition column, or [partition the table](/guides/tables/partitioning/) by what queries filter on.
2. **Are the files small?** Many small files cost more than a few large ones. Run [`MERGE SPLITS`](/guides/maintenance/merge-splits/).
3. **Does Spark filter rows itself?** In `EXPLAIN`, a `Filter` above the scan holds what the index did not answer. A range on a column without fast data, a function call or a cast can be the reason. See [filters](/guides/query/filters/).
4. **Does it return columns you do not need?** In a standalone table, a decimal, struct, array, map or `text` column makes it read whole rows, also for the other columns. Leave such columns out of the `SELECT`.
5. **Is an aggregate computed by Spark?** Set the aggregate policy to `refuse` once. The error tells you why the index could not do it. See [aggregates](/guides/query/aggregates/#when-an-aggregate-cannot-be-pushed).
6. **Is it only the first run?** Then the time goes into reading from object storage. [Prewarm](/guides/operations/caches-and-prewarm/#prewarm) the table, and check with `DESCRIBE INDEXTABLES DISK CACHE` that the cache is on and large enough.
7. **Does it return very many rows?** An index helps to find a few rows. Reading most of a table is a scan, and a columnar table is better at that.

For more detail, [trace the query](/guides/operations/profiling/).

## Writes are slow, or make many small files

- Each task writes at least one file for each partition it has rows for. Fewer, larger input partitions make fewer files.
- `write.optimizeWrite.enabled` shuffles rows before the write so that it makes fewer, larger files. The write shuffles all rows, and later reads and merges have fewer files to open.
- `mergeOnWrite.enabled` merges small files in the background after a write.
- Index as `text` only the columns people search in. Tokenized text adds the most to the index.
- `DESCRIBE INDEXTABLES COMPONENT SIZES` shows which column takes the space.
