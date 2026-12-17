---
title: Filters and pushdown
description: Which SQL filters the index answers, which the engine re-checks, and how to control what happens when the index cannot answer one.
sidebar: { order: 2 }
lid:
  reviewed: 44c04db
  fingerprint: e7793b59a5f5
  class: derived
  cites: [SPARK-RD-FLT, SPARK-RD-ACC, CORE-QRY-CMP, CORE-QRY-NULL, CORE-QRY-TREE, SPARK-CFG-ACC, DF-AD-PUSH, CORE-SRCH-CMP-035, CORE-SRCH-CMP-8225, CORE-SFLT, DF-AD-IR, CORE-SRCH-CMP-8221, CORE-SRCH-CMP-8222, CORE-SRCH-CMP-8223]
  docs: [spark/read/read-design.md#Acceleration Policy Decision Points]
engine: [spark, datafusion]
---

Ordinary SQL predicates are first-class in IndexTables. You do not need `indexquery` to benefit from the index: equality, `IN`, range and null tests are handed to it automatically.

```sql
SELECT * FROM events
WHERE trace_id = '7f3a9c'                       -- exact match
  AND status IN (500, 502, 503)                 -- set membership
  AND ts BETWEEN '2026-11-01' AND '2026-11-02'  -- range
  AND user_id IS NOT NULL;                      -- presence
```

## What happens to each filter

Every part of a `WHERE` clause ends up in one of three places:

| Outcome | Meaning | Engine re-checks? |
|---|---|---|
| **Answered by the index** | The index returns exactly the matching rows | No |
| **Narrowed by the index** | The index returns a superset; the engine filters it | Yes |
| **Evaluated by the engine** | The index is not used for this predicate | Yes |

The result is always correct. What changes is how much is read.

| Predicate | On | Outcome |
|---|---|---|
| `=`, `IN` | Whole-value string, number, boolean, date, timestamp | Answered by the index |
| `<`, `<=`, `>`, `>=`, `BETWEEN` | Columns with fast data | Answered by the index |
| `IS NULL`, `IS NOT NULL` | Columns with fast data | Answered by the index |
| Any of the above | Partition columns | Answered while planning, from the transaction log |
| `=` | Tokenized text column | Narrowed by the index, then re-checked |
| `LIKE`, functions, arithmetic, casts | Any | Evaluated by the engine |
| `AND`, `OR`, `NOT` | Combinations of the above | Pushed as a tree; each leaf decided on its own |

To search inside text, use [`indexquery`](/guides/query/indexquery/) instead of `LIKE`.

## Fast data

Range filters, null tests and aggregates read a column's *fast data*: a compact per-row form of its values. You can choose which columns have fast data when writing a standalone table. If a column lacks it, a range filter on that column cannot be answered by the index.

Control it at write time with `indexing.fastfields` and `indexing.nonfastfields`. See [field types](/guides/tables/field-types/).

## When the index cannot answer

For some operations, falling back to the engine is slow enough that you may prefer to know. The *acceleration policy* sets what happens when the index cannot answer a range filter, a null test or an aggregate.

| Policy | Effect |
|---|---|
| `fallback` | The engine computes it. Nothing is logged |
| `warn` | The engine computes it, a warning is logged once per table, column and kind, and a metric is incremented |
| `refuse` | The query fails with an error naming the table, the column, the reason and the setting that would allow the fallback |

Set it globally, per kind of operation, or per column:

| Key | Scope |
|---|---|
| `acceleration.policy` | Everything |
| `acceleration.policy.rangeFilter`, `.nullFilter`, `.aggregation` | One kind of operation |
| `acceleration.column.<column>.policy` | One column |

The most specific setting wins. See [aggregates](/guides/query/aggregates/) for aggregation policy. Defaults are in the [configuration reference](/reference/configuration/).

Predicates the index was never going to answer, such as `LIKE` or a function call, are evaluated by the engine without a warning.

## Companion tables

A companion can leave columns out of the index. When the core receives a supported residual filter, it tests comparisons, `IN` and null checks on the Parquet values it retrieves.

A missing struct member can affect both the result columns and the filter. For example, consider a query that selects `payload` and filters on `payload.x` when an older file lacks `x`.

- **Check the projected schema first.** For ordinary structs, the reader can supply null for a missing nullable member when the companion records a Parquet source or a Delta source with column mapping explicitly disabled. If the source metadata does not establish that match by name, or the missing member itself is non-nullable, the scan fails before returning rows from that file.
- **Only if the scan can proceed**, the reader leaves a residual condition that depends on the missing member for the engine to recheck. It cannot drop rows from that file on the strength of that condition. Other independent conditions can still filter rows.

The separate [native source filter](/reference/availability/) is planned.

## In DataFusion

The adapter reports each filter to DataFusion as exact, inexact or unsupported, which is DataFusion's form of the three outcomes above. There is no acceleration policy: DataFusion always evaluates what the index does not answer.

## See what was pushed

`EXPLAIN` shows the pushed filters on the IndexTables scan. Predicates that remain in a `Filter` node above the scan are evaluated by Spark.
