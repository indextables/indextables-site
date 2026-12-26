---
title: Fast and exact read modes
description: Exact mode returns every matching row by default. Use LIMIT or opt into fast mode to explore.
sidebar: { order: 4 }
lid:
  reviewed: aa00f0b
  fingerprint: b4b81c7bcae2
  class: derived
  cites: [SPARK-RD-MODE, SPARK-RD-LIM, CORE-SRCH-MODE, DF-AD-PUSH, SPARK-CFG-RD]
  docs: [spark/read/read-design.md#Read Modes and the Fast-Mode Cap]
engine: [spark]
---

For interactive exploration, add an explicit `LIMIT`. The bound is visible in the query and Spark can stop early when it can safely push it down.

```sql
SELECT id, message FROM events WHERE message indexquery 'disk' LIMIT 20;
```

For a dashboard or another client that cannot add a `LIMIT`, opt into fast mode for plain reads. Reset the session setting when you finish exploring.

```sql
SET spark.indextables.read.mode=fast;
SELECT id, message FROM events WHERE message indexquery 'disk';
RESET spark.indextables.read.mode;
```

## Read modes

**`exact` is the Spark default.** A plain query returns every matching row from its snapshot. `complete` is an alias for `exact`. In `fast` mode, a plain query without an explicit bound returns up to `read.defaultLimit` rows, 250 by default.

For one read, use `.option("spark.indextables.read.mode", "fast")` on the Spark reader. The read option takes precedence over the table's transaction-log property, which takes precedence over the session setting. Changing the resolved mode makes a fresh query bypass the existing cache.

| Query or client | What it returns |
|---|---|
| SQL `LIMIT n` or DataFrame `.limit(n)` | Up to `n` matching rows in either mode, even if `n` exceeds the fast-mode cap. |
| `show(n)`, `head(n)` and `take(n)` | The client's explicit preview bound. |
| Aggregates, sorts, distinct and windows | Complete results under the aggregation acceleration policy. In fast mode, `spark.indextables.read.capComputedResults=true` can cap an eligible result after computation. |
| Joins, subqueries and set operations | Supported in exact mode. Spark refuses them during planning if any participating IndexTables read uses fast mode. |
| Caches, writes and streaming | Cache partitions and writes receive complete input. Fast mode can cap an eligible result from a cached fast-mode plan. Streaming reads the files admitted by its own options. |

The fast-mode cap applies per query to eligible client results such as `collect()`, `toPandas()`, `toLocalIterator()` and Spark Connect fetches. When the result reaches the cap, the driver warns that it may be truncated and the Spark UI exposes the `fastModeTruncated` metric. Use exact mode for exports that need every matching row.

## Joins, subqueries and set operations

Spark refuses these batch queries during planning when any participating IndexTables read uses fast mode, including a read through a cached DataFrame. The restriction covers joins, subquery expressions such as `IN (SELECT …)` and `EXISTS`, and set operations such as `UNION`, `INTERSECT` and `EXCEPT`. An explicit `LIMIT` does not lift it. Keep exact mode for these queries and add a `LIMIT` for exploration.

A derived table in `FROM`, a view and a `WITH` query read once are allowed. Writes and streaming still receive complete input, including writes whose input is a join.

## DataFusion and Python

DataFusion and the native Python readers return all matching rows by default. Use the engine's own limit or preview for exploration.
