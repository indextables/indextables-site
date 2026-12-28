---
title: Filters and pushdown
description: Which SQL filters the index answers, which the engine re-checks, and how to control what happens when the index cannot answer one.
sidebar: { order: 2 }
lid:
  reviewed: aa00f0b
  fingerprint: 8b1dee981b2d
  class: derived
  cites: [SPARK-RD-FLT, SPARK-RD-ACC, CORE-ACC-SRC, CORE-QRY-LIT, CORE-QRY-JSON, CORE-QRY-CMP, CORE-QRY-NULL, CORE-QRY-TREE, SPARK-CFG-ACC, DF-AD-PUSH, CORE-SRCH-CMP-035, CORE-SRCH-CMP-8225, CORE-SFLT, DF-AD-IR, CORE-SRCH-CMP-8221, CORE-SRCH-CMP-8222, CORE-SRCH-CMP-8223, CORE-QRY-PAT, SPARK-RD-MET-3361, CORE-CF-FB]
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

What changes is how much is read, not which rows match. The [known limits](/reference/known-limits/) name the few exceptions, such as very long values. A filter that the index answers alone treats `-0.0` and `0.0` as equal, as Spark does.

| Predicate | On | Outcome |
|---|---|---|
| `=`, `IN` | Whole-value string, number, boolean, date, timestamp | Answered by the index |
| `!=`, `NOT IN` | The same columns, when they have fast data | Answered by the index |
| `<`, `<=`, `>`, `>=`, `BETWEEN` | Whole-value string, number, date and timestamp columns with fast data | Answered by the index |
| `IS NULL`, `IS NOT NULL` | Scalar columns with fast data, except tokenized text | Answered by the index |
| `=`, `IN` | Decimal | Answered by the index |
| `<`, `>`, `BETWEEN` | Decimal, boolean, binary | Evaluated by the engine |
| Any of the above | Partition columns, decimals included | Answered from the transaction log, without opening an index file |
| `=`, `IN` | Tokenized text column | Narrowed by the index, then re-checked |
| `<`, `>`, `BETWEEN`, `IS NULL`, `IS NOT NULL` | Tokenized text column | Evaluated by the engine |
| `=`, `IN`; ranges on numbers | A struct member, such as `metadata.city = 'Lisbon'` | Answered by the index. In a companion of a Delta table with [column mapping](/guides/companions/delta/#column-mapping), a renamed member is checked by the engine |
| `LIKE 'abc%'`, `LIKE '%abc'`, `LIKE '%abc%'` | Indexed whole-value string | Answered by the index when its files record support for whole-value patterns and the pattern fits the regular expression compile limit. Otherwise the engine evaluates it |
| Other `LIKE` patterns such as `'%a%b'`, `ILIKE`, `RLIKE`, functions, arithmetic, casts, map keys, `array_contains` | Any | Evaluated by the engine, which can have to scan every row that passes the other filters |
| `AND`, `OR`, `NOT` | Combinations of the above | Pushed as a tree; each leaf decided on its own |

To search for words in a tokenized text column, use [`indexquery`](/guides/query/indexquery/). The index does not answer `LIKE` on such a column.

## Fast data

Range filters, null tests and aggregates read a column's *fast data*: a compact per-row form of its values. You can choose which columns have fast data when writing a standalone table. If a column lacks it, the index cannot answer a range filter or a null test on that column. A tokenized text column's fast data holds words, not whole values, so it does not serve these either.

Control it at write time with `indexing.fastfields` and `indexing.nonfastfields`. See [field types](/guides/tables/field-types/).

## When the index cannot answer

For some operations, falling back to the engine is slow enough that you may prefer to know. The *acceleration policy* is a Spark setting for what happens when a range filter or a null test needs fast data the column does not have, or when an aggregate cannot be pushed.

| Policy | Effect |
|---|---|
| `fallback` | The engine computes it. Nothing is logged |
| `warn` | The engine computes it, a warning is logged once per table, column and kind, and a metric is incremented |
| `refuse` | The query fails with an error naming the table, the column, the reason and the setting that would allow the fallback |

Set it globally, per kind of operation, or per column:

| Key | Scope |
|---|---|
| `acceleration.policy` | Everything |
| `acceleration.policy.rangeFilter`, `.nullFilter`, `.aggregation`, `.sort` | One kind of operation |
| `acceleration.column.<column>.policy` | One column |

Prefix each key with `spark.indextables.`. For example:

```python
spark.conf.set("spark.indextables.acceleration.policy.rangeFilter", "refuse")
```

The most specific setting wins. See [aggregates](/guides/query/aggregates/) for aggregation policy. Defaults are in the [configuration reference](/reference/configuration/).

Other predicates the index does not answer, such as `RLIKE`, a function call or a range on a tokenized text column, are evaluated by the engine without a warning, whatever the policy is.

## Companion tables

A companion can leave columns out of the index. A filter on such a column has no index to use, so it is tested on the source Parquet values. IndexTables can do that itself while it reads the source, before rows reach the engine. This is the *native source filter*. It is automatic and needs no setting. The engine still re-checks these filters, so results do not change.

It applies to a condition when every column in it is outside the index and the condition combines only these tests with `AND`, `OR` and `NOT`:

- `=`, `!=`, `<=>`, `<`, `<=`, `>`, `>=` and `IN` against literals, and null tests;
- starts-with, ends-with and contains tests, such as `LIKE 'abc%'`, on a top-level string column.

The column can be top-level or a member of a struct. Integer, floating-point, decimal, boolean, date, timestamp and string columns are supported. Strings with a non-binary collation are not. Neither is a path through an array or a map.

Where the source file's own statistics, Bloom filters or dictionaries show that nothing can match, the reader can skip that file, row group or page range. To rule out files without opening them, it can use value ranges recorded when the companion's index files are built. Index files built by earlier versions have no such ranges; their filters still work, but the reader has to open each candidate source file.

### When a struct member is missing

A missing struct member can affect both the result columns and the filter. For example, consider a query that selects `payload` and filters on `payload.x` when an older file lacks `x`.

- **Check the projected schema first.** For ordinary structs, the reader can supply null for a missing nullable member when the companion records a Parquet source or a Delta source with column mapping explicitly disabled. If the source metadata does not establish that match by name, or the missing member itself is non-nullable, the scan fails before returning rows from that file.
- **Only if the scan can proceed**, the reader leaves a residual condition that depends on the missing member for the engine to recheck. It cannot drop rows from that file on the strength of that condition. Other independent conditions can still filter rows.

## In DataFusion

The adapter reports each filter to DataFusion as exact, inexact or unsupported, which is DataFusion's form of the three outcomes above. There is no acceleration policy: DataFusion always evaluates what the index does not answer.

## See what was pushed

`EXPLAIN` shows the filters and aggregates the index answers under `pushed=[…]` and `aggregation=[…]` on the IndexTables scan. Predicates that remain in a `Filter` node above the scan are evaluated by Spark.

For a companion in Spark, the scan also shows how it treats filters on columns outside the index:

| Entry | Lists |
|---|---|
| `NativeFilters` | Conditions tested while reading the source |
| `HostOnlyFilters` | Conditions left entirely to Spark, each with a reason |

| Reason | Meaning |
|---|---|
| `OTHER_COLUMN` | The condition also uses an indexed column or a partition column |
| `PREDICATE_FORM` | The test is not one of the supported forms |
| `NESTED_PATH` | The path crosses an array or a map, or does not exist |
| `COLUMN_TYPE` | The column's type is not supported |
| `COLLATION` | The string comparison uses a non-binary collation |
| `LITERAL` | The literal has no exact value in the column's type |

The scan node in the Spark UI reports the metrics `nativeFilterRowsRemoved`, `nativeFilterFilesSkipped`, `nativeFilterRowGroupsSkipped`, `nativeFilterPagesSkipped` and `hostOnlyFilters`.
