---
title: "Worked example: search application logs"
description: One table from first write to daily operation, in Python and SQL, with text, IP and JSON columns, counts and maintenance.
sidebar: { order: 1 }
lid:
  reviewed: 0b30cc4
  fingerprint: b6f615f73bc8
  class: derived
  cites: [SPARK-WR-MODE, SPARK-RD-IQ, SPARK-RD-FLT, SPARK-RD-AGG, SPARK-RD-BKT, SPARK-RD-MODE, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-DROP, SPARK-OPS-DCS, CORE-FM-MODE, CORE-PE-LAYOUT]
engine: [spark]
---

This example follows one table through its life: design it, load it, ask it questions, and keep it healthy. It runs on one machine. Give the driver at least 4 GB (`--driver-memory 4g`), which the merge step needs. Start a session as in [Get started with Spark](/start/spark/), then run the steps in order.

## The data

Application logs: a message, an exact trace ID, a client address, and JSON details that differ from row to row.

| Column | Asked as | So it is |
|---|---|---|
| `message` | Words inside the text | Indexed as `text` |
| `trace_id`, `service`, `level` | The exact value | Left as whole values, the default for strings |
| `client_ip` | An address or a network | Indexed as `ip` |
| `details` | Values inside a JSON object | Indexed as `json` |
| `ts` | A time range | Left as it is |
| `day` | In almost every question, and to expire old data | The partition column |

Do not partition by `service` or `trace_id`. The index already finds those, and each extra partition means more, smaller files.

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
     .otherwise("request served").alias("message"),
    F.concat(F.lit("10.0."), (n % 4).cast("string"), F.lit("."), (n % 250).cast("string")).alias("client_ip"),
    F.to_json(F.struct(
        F.struct(F.when(n % 2 == 0, "Lisbon").otherwise("New York").alias("city")).alias("user"),
        (n % 900).alias("latency_ms"))).alias("details"))
  .withColumn("day", F.to_date("ts")))

(logs.write.format("indextables")
  .option("spark.indextables.indexing.typemap.message", "text")
  .option("spark.indextables.indexing.typemap.client_ip", "ip")
  .option("spark.indextables.indexing.typemap.details", "json")
  .partitionBy("day")
  .mode("append")
  .save(root))

spark.read.format("indextables").load(root).createOrReplaceTempView("logs")
```

Or load it from SQL. The modes are session settings there. On Spark 4.2, tables by name also need [one more setting](/guides/catalogs/tables-by-name/#set-up). After `logs.createOrReplaceTempView("raw_logs")`:

```sql
SET spark.indextables.indexing.typemap.message = text;
SET spark.indextables.indexing.typemap.client_ip = ip;
SET spark.indextables.indexing.typemap.details = json;

CREATE TABLE log_search USING indextables
PARTITIONED BY (day)
LOCATION '/data/log-search-sql'
AS SELECT * FROM raw_logs;

RESET spark.indextables.indexing.typemap.message;
RESET spark.indextables.indexing.typemap.client_ip;
RESET spark.indextables.indexing.typemap.details;
```

The modes are part of the table from now on. Later appends do not need to repeat them; a full overwrite does.

## Ask questions

**One request.** An exact match on a value that occurs once:

```sql
SELECT ts, service, message FROM logs WHERE trace_id = 'trace-4200';
```

**Words in the text**, with ordinary filters beside them:

```sql
SELECT ts, trace_id, message FROM logs
WHERE message TEXTSEARCH 'timeout AND payment'
  AND service = 'checkout'
  AND day = DATE '2026-11-01'
ORDER BY ts
LIMIT 20;
```

`TEXTSEARCH` is `indexquery` with a check: it fails if the column is not indexed as `text`, where `indexquery` would find only whole values. Always filter on `day` as well as `ts` when you can. The filter on the partition column removes whole days before any index file is opened.

**A network, a range of addresses, and values inside JSON:**

```sql
SELECT count(*) FROM logs WHERE client_ip indexquery '10.0.1.0/24';
SELECT count(*) FROM logs WHERE client_ip indexquery '[10.0.1.5 TO 10.0.1.99]';

SELECT trace_id FROM logs WHERE details indexquery 'details.user.city:"New York"' LIMIT 5;
SELECT trace_id FROM logs WHERE details indexquery 'details.latency_ms:>850' LIMIT 5;
```

A path starts with the name of the JSON column.

**Errors for each day and each hour**, computed in the index:

```sql
SELECT day, count(*) AS errors FROM logs WHERE level = 'ERROR' GROUP BY day ORDER BY day;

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

**All the matching rows, not a sample.** `collect()` stops at 250 rows in [fast mode](/guides/query/read-modes/), the default. For an export, ask for exact mode:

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
MERGE SPLITS '/data/log-search' WHERE day = DATE '2026-11-01';

-- Remove days past their lifetime. There is no undo, so look first what the condition selects.
DROP INDEXTABLES PARTITIONS FROM '/data/log-search' WHERE day < DATE '2026-10-01';

-- See what a purge would delete.
PURGE INDEXTABLE '/data/log-search' DRY RUN;
```

On local disk a purge deletes nothing, also without `DRY RUN`, because a local file system has no storage clock to measure age with. The message says so. On S3, run it once a day; it frees the space of a merge [after about 30 days](/guides/maintenance/purge/#when-a-file-can-be-deleted).

To see which columns take the space:

```sql
DESCRIBE INDEXTABLES COMPONENT SIZES '/data/log-search' WHERE day = DATE '2026-11-01';
```

## Next

- The same questions over a table you already have: [companions](/guides/companions/overview/).
- [Concurrent reads and writes](/concepts/concurrency/), when several jobs share the table.
- [Production checklist](/guides/operations/production-checklist/).
