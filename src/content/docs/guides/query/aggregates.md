---
title: Counts, sums and grouped results
description: Aggregates computed in the index, bucket functions for histograms, and what happens when an aggregate cannot be pushed.
sidebar: { order: 3 }
lid:
  reviewed: 532725d
  fingerprint: b4e48cf0ddcc
  class: derived
  cites: [SPARK-RD-AGG, SPARK-RD-BKT, CORE-AGG-EXEC, CORE-AGG-META, CORE-AGG-BKT, CORE-AGG-CAP, SPARK-CFG-ACC, DF-AD-AGG]
  docs: [spark/read/read-design.md#Aggregate Pushdown, spark/read/read-design.md#Bucket Functions]
engine: [spark, datafusion]
---

Aggregates are computed inside the index, from fast data, without materialising the matching rows.

```sql
SELECT service, count(*) AS errors, max(latency_ms) AS worst
FROM events
WHERE message indexquery 'timeout' AND day = DATE '2026-11-01'
GROUP BY service;
```

## What is pushed

| | Spark | DataFusion |
|---|---|---|
| `COUNT(*)`, `COUNT(col)` | Yes | Yes |
| `SUM` of an integer or floating-point column | Yes | Yes |
| `MIN`, `MAX` of a number, date, timestamp, boolean or whole-value string column | Yes | Yes |
| `AVG` | Yes, as `SUM` and `COUNT` | No |
| `GROUP BY` columns | Yes | Yes |
| `GROUP BY` bucket functions | Yes | No |
| `COUNT(DISTINCT col)` | No | No: DataFusion counts them |
| Aggregates over expressions or with `FILTER`, `percentile`, `stddev` | No | No |
| `SUM`, `AVG` of a decimal column | No | No |
| `MIN`, `MAX` of a decimal column | Partition columns only | Partition columns only |
| Any aggregate that reads a tokenized text column, `COUNT(col)` included | No | No |

The engine always performs the final combine. In a few cases the result [differs from Spark's own](#where-a-result-can-differ).

Some aggregates need no index at all. A count with no filter, or with a filter on partition columns only, is answered from row counts in the transaction log. An ungrouped `MIN` or `MAX` under the same conditions is answered from per-file bounds. On a companion with [changes that are not synced yet](/guides/companions/unsynced-rows/#counts-and-other-aggregates), counts of whole partitions are the only aggregates that are answered.

## Where a result can differ

| What | When | What to do |
|---|---|---|
| `try_sum` of a `BIGINT` column gives a wrong number instead of `NULL`; in ANSI mode the query fails instead | The sum inside one task leaves the range of `BIGINT` | Allow the fallback, and write `try_cast(try_sum(CAST(c AS DECIMAL(38, 0))) AS BIGINT)`. The setting alone does not help |
| `avg` of a `BIGINT` column differs from Spark's on another table | Values or sums beyond 2^53. The index adds whole numbers exactly, Spark rounds them | The index's result is the more exact one. For Spark's own, allow the fallback and write `avg(CAST(c AS DOUBLE))` |
| `count(DISTINCT <constant>)` gives another number than 1 | Always | Write `if(count(*) > 0, 1, 0)` |
| `GROUP BY`, `min` and `max` cut very long values, and `=` misses them | `BINARY` values of more than 65,530 bytes, and as long texts in `storeonlyfields` columns or in the companion mode `text_and_string` | Compare and group by a hash, `sha2(c, 256)`, with the fallback allowed |

To allow the fallback, see [below](#when-an-aggregate-cannot-be-pushed).

## Bucket functions

Three Spark functions group rows into buckets. They are pushed when used as `GROUP BY` expressions.

| Function | Groups by |
|---|---|
| `indextables_date_histogram(col, interval[, offset[, min_doc_count]])` | Fixed time intervals. `interval` is a string such as `'5m'`, `'1h'` or `'1d'` (units `ms`, `s`, `m`, `h`, `d`) |
| `indextables_histogram(col, interval[, offset[, min_doc_count]])` | Fixed numeric intervals |
| `indextables_range(col, name1, from1, to1, …)` | Named ranges `[from, to)`. A `NULL` bound is open-ended |

```sql
SELECT indextables_date_histogram(ts, '1h') AS hour, count(*)
FROM events
WHERE message indexquery 'timeout'
GROUP BY indextables_date_histogram(ts, '1h')
ORDER BY hour;
```

Time buckets start at multiples of the interval in UTC; the offset moves them. Ranges must not overlap, and a row outside every range gets a `NULL` name. `min_doc_count` drops buckets with fewer rows.

A bucket is returned only when at least one row falls in it. Arguments must be literals; anything else fails at analysis with the parameter, the value and the accepted form.

## When an aggregate cannot be pushed

When Spark computes an aggregate itself, it may need to read every matching row. The *aggregation policy* decides whether that is allowed. For aggregates the policy is `refuse` unless you set it. The query then fails, normally before any task starts, with the message `IndexTables cannot accelerate the aggregation …`. The error names the table, the column, the reason and the setting to change. If you see it, either change the query or allow the fallback.

Common reasons:

| Reason | Fix |
|---|---|
| The column has no fast data | Write the table with fast data for it: see [field options](/guides/tables/field-types/#field-options) |
| The aggregate reads a tokenized text column | Use a whole-value column instead |
| `AVG` of an integer column whose total could exceed a 64-bit integer | Allow the fallback |
| A filter the index cannot answer exactly sits under the aggregate | Change the filter, or allow the fallback |
| It groups by an expression, such as `date_trunc('day', ts)` | Group by a partition column, or by `indextables_date_histogram(ts, '1d')` |
| It is `COUNT(DISTINCT …)`, or another function not listed above | Allow the fallback |

To let Spark compute it instead:

```python
spark.conf.set("spark.indextables.acceleration.policy.aggregation", "warn")   # or "fallback"
```

A Spark-computed aggregate is correct. Fast mode's row limit never applies to the input of an aggregate.

`SELECT DISTINCT` and `dropDuplicates` are not refused. Where the index can answer them exactly they are pushed; otherwise Spark computes them.

In DataFusion there is no policy: an aggregate that is not pushed is computed by DataFusion. Install the pushdown with `install_aggregate_pushdown` when you build the session; see [the adapter guide](/guides/datafusion/adapter/).
