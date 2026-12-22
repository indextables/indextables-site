---
title: "Worked example: search application logs"
description: One table from first write to daily operation, with text search, exact match, time ranges, counts and maintenance.
sidebar: { order: 1 }
lid:
  reviewed: 03d51a0
  fingerprint: e85844b7368a
  class: derived
  cites: [SPARK-WR-MODE, SPARK-RD-IQ, SPARK-RD-FLT, SPARK-RD-AGG, SPARK-RD-BKT, SPARK-RD-MODE, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-DROP, SPARK-OPS-DCS, CORE-FM-MODE, CORE-PE-LAYOUT]
engine: [spark]
---

This example follows one table through its life: design it, load it, ask it questions, and keep it healthy. It runs on one machine. Give the driver at least 4 GB (`--driver-memory 4g`), which the merge step needs. Start a session as in [Get started with Spark](/start/spark/), then run the steps in order.

## The data

Application logs. Each row has a time, a service, a level, a trace ID and a message. People ask three kinds of question:

- What happened to request `trace-42`?
- Which messages mention a timeout in the checkout service?
- How many errors were there each hour?

## Design the table

| Column | Asked as | So it is |
|---|---|---|
| `message` | Words inside the text | Indexed as `text` |
| `trace_id`, `service`, `level` | The exact value | Left as whole values, the default for strings |
| `ts` | A time range | Left as it is |
| `day` | In almost every question, and to expire old data | The partition column |

Do not partition by `service` or `trace_id`. The index already finds those quickly, and each extra partition means more, smaller files.

## Load it

```python
from pyspark.sql import functions as F

root = "/data/log-search"   # use a fresh directory

n = F.col("id")
logs = (spark.range(20000).select(
    F.expr("timestamp'2026-11-01 00:00:00' + make_interval(0,0,0,0,0,0,id * 8)").alias("ts"),
    F.element_at(F.array(F.lit("checkout"), F.lit("search"), F.lit("login")), (n % 3 + 1).cast("int")).alias("service"),
    F.when(n % 50 == 0, "ERROR").otherwise("INFO").alias("level"),
    F.concat(F.lit("trace-"), n.cast("string")).alias("trace_id"),
    F.when(n % 100 == 0, "connection timeout while calling the payment gateway")
     .when(n % 50 == 0, "payment declined by issuer")
     .otherwise("request served").alias("message"))
  .withColumn("day", F.to_date("ts")))

(logs.write.format("indextables")
  .option("spark.indextables.indexing.typemap.message", "text")
  .partitionBy("day")
  .mode("append")
  .save(root))

spark.read.format("indextables").load(root).createOrReplaceTempView("logs")
```

The `text` setting is part of the table from now on. Later appends do not need to repeat it, and a read cannot change it.

## Ask questions

**One request.** An exact match on a value that occurs once:

```sql
SELECT ts, service, message FROM logs WHERE trace_id = 'trace-4200';
```

**Words in the text**, with ordinary filters beside them:

```sql
SELECT ts, trace_id, message FROM logs
WHERE message indexquery 'timeout AND payment'
  AND service = 'checkout'
  AND day = DATE '2026-11-01'
ORDER BY ts
LIMIT 20;
```

Always filter on `day` as well as `ts` when you can. The filter on the partition column removes whole days before any index file is opened.

**Errors for each hour**, computed in the index:

```sql
SELECT indextables_date_histogram(ts, '1h') AS hour, count(*) AS errors
FROM logs
WHERE level = 'ERROR' AND day = DATE '2026-11-01'
GROUP BY indextables_date_histogram(ts, '1h')
ORDER BY hour;
```

**A search word that comes from a user.** Bind it as a parameter. Do not paste it into the SQL text:

```python
spark.sql("SELECT trace_id FROM logs WHERE message indexquery :q", args={"q": "declined"}).show()
```

**All the matching rows, not a sample.** `collect()` may stop at a limit in [fast mode](/guides/query/read-modes/). For an export, ask for exact mode:

```python
errors = (spark.read.format("indextables")
  .option("spark.indextables.read.mode", "exact")
  .load(root)
  .where("level = 'ERROR'"))
print(errors.count(), len(errors.collect()))   # 400 400
```

## Keep it healthy

Every load adds files. Once a day:

```sql
-- Combine yesterday's small files. Partitions that no longer change need this once.
MERGE SPLITS '/data/log-search' WHERE day = '2026-11-01';

-- Remove days past their lifetime.
DROP INDEXTABLES PARTITIONS FROM '/data/log-search' WHERE day < '2026-10-01';

-- See what a purge would delete, then run it without DRY RUN.
PURGE INDEXTABLE '/data/log-search' DRY RUN;
```

On local disk a purge deletes nothing, because a local file system has no storage clock to measure age with. The message says so. See [when a purge deletes nothing](/guides/maintenance/purge/#when-a-purge-deletes-nothing).

To see which columns take the space (read the result [with `collect()`, not `show()`](/guides/operations/troubleshooting/#known-defects)):

```sql
DESCRIBE INDEXTABLES COMPONENT SIZES '/data/log-search' WHERE day = '2026-11-01';
```

## Next

- The same questions over a table you already have: [companions](/guides/companions/overview/).
- [Concurrent reads and writes](/concepts/concurrency/), when several jobs share the table.
- [Production checklist](/guides/operations/production-checklist/).
