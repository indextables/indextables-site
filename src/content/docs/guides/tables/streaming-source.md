---
title: Read a table as a stream
description: Use a standalone table as a Structured Streaming source, by path or by name.
sidebar: { order: 5 }
lid:
  reviewed: 532725d
  fingerprint: dc2d3e543e64
  class: derived
  cites: [SPARK-STR-IF, SPARK-STR-OPT, SPARK-STR-OFF, SPARK-STR-ADM, SPARK-STR-CHG, SPARK-STR-CMP, SPARK-CAT-STR]
engine: [spark]
---

A standalone table can be read with Structured Streaming. The stream delivers the table's current contents, then each new commit as it lands. **Keep the checkpoint folder for as long as the stream lives, and give each stream one of its own.** On a cluster it must be in storage that every machine reaches.

```python
stream = (spark.readStream.format("indextables")
  .option("maxFilesPerTrigger", 500)
  .load("s3://my-bucket/events"))

# or by name
stream = spark.readStream.table("logs.events")

(stream.where("message indexquery 'error'")
  .writeStream.format("console")
  .option("checkpointLocation", "/data/stream-checkpoint")
  .start())
```

With the session extension enabled, `indexquery` is pushed into each micro-batch.

## Options

Options are given without a prefix.

| Option | Effect |
|---|---|
| `maxFilesPerTrigger` | The largest number of index files in one batch; 1,000 if you leave it out |
| `maxBytesPerTrigger` | Ends a batch when it has reached this size. The last file can take it over. No limit if you leave it out |
| `startingVersion` | Start from the changes of this table version, included, instead of the current contents. `latest` delivers only later commits |
| `startingTimestamp` | Start from the first version committed at or after this time. If it is later than the newest commit, a warning says so and the stream waits for the next one |
| `skipChangeCommits` | Skip commits that remove data instead of failing on them. Rows such a commit adds are skipped too |

Set at most one of `startingVersion` and `startingTimestamp`. They matter only on the first start: a query restarted from its checkpoint continues where it stopped.

## How commits are treated

| Commit | Effect on the stream |
|---|---|
| Append | Its rows are delivered |
| Merge of small files | Nothing is re-delivered; the rows were already seen |
| Overwrite, or a partition drop | The stream fails, unless `skipChangeCommits` is set |

The `ignoreChanges` and `ignoreDeletes` options of other formats are rejected; use `skipChangeCommits`.

## When a stream stops

| The error says | Do this |
|---|---|
| The stream reached a change commit | Set `skipChangeCommits`, or start from a new checkpoint |
| The stream reached a schema change | Start from a new checkpoint |
| The transaction log was replaced | The location now holds another table. Start from a new checkpoint. The stream does not always notice: stop it before you delete the table or put a repaired log in its place |
| A `startingVersion` or a version it still needs has expired | A purge or `TRUNCATE INDEXTABLES TIME TRAVEL` removed it. Use a version at or above the one in the message, with a new checkpoint. Or start without `startingVersion`, with a new checkpoint **and a new, empty target**: the stream then delivers all rows again. `latest` skips the rows from before |

## Limits

- Companion tables cannot be read as a stream.
- `Trigger.Once` is refused. Use `Trigger.AvailableNow`, which reads what is there now in bounded batches and stops.
- There is no streaming sink: `writeStream.format("indextables")` fails.

## Write a stream into a table

Write each batch in a `foreachBatch` function, into a standalone table. **Spark can repeat a batch** after a failure, and an append then stores its rows twice. The options `txnAppId` and `txnVersion` of Delta have no effect here. So let each batch replace a partition of its own. The table must exist and be partitioned by `batch`:

```python
from pyspark.sql import functions as F

def write_batch(rows, batch_id):
    (rows.withColumn("batch", F.lit(batch_id)).write.format("indextables")
      .option("replaceWhere", f"batch = {batch_id}")
      .mode("overwrite").save("s3://my-bucket/events"))
```

Many batches make many small partitions; choose long triggers. For a Delta or Iceberg table with a companion, write the stream to the source with its own engine, then [sync](/guides/companions/sync/). A dual write in `foreachBatch` is refused.
