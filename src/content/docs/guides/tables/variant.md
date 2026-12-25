---
title: Variant columns
description: Store and search semi-structured values with Spark 4.2 Variant columns.
sidebar: { order: 4 }
lid:
  reviewed: 532725d
  fingerprint: e378fddaea49
  class: derived
  cites: [CORE-FM-TYPE-031, CORE-FM-TYPE-032, CORE-FM-TYPE-033, CORE-FM-JSON-015, CORE-QRY-IQ-037, CORE-QRY-IQ-038, CORE-FM-CAP-028, CORE-FM-JSON]
  docs: [core/field-model/field-model-design.md#Variant columns]
engine: [spark]
---

A Variant column holds a self-describing value per row: an object, an array or a primitive. IndexTables indexes top-level Variant columns of standalone tables on Spark 4.2.

## Write and search

```python
root = "/data/variant-demo"   # a new folder that you can write to

df = spark.sql("""
  SELECT 1 AS id, parse_json('{"user": {"city": "Lisbon"}, "tags": ["a", "b"]}') AS payload
""")
df.write.format("indextables").mode("append").save(root)

spark.read.format("indextables").load(root).createOrReplaceTempView("t")
```

```sql
SELECT id FROM t WHERE payload indexquery 'payload.user.city:Lisbon';
```

The path starts with the column's name, also when that column is the one being searched. Text inside the value is matched whole unless you [tokenize it](#addressing-paths).

The column is indexed as JSON, so paths inside it are searched with `indexquery`. The original value is stored beside the index and reads back exactly as written.

## Addressing paths

| Value | Path |
|---|---|
| Key `city` inside `user` | `payload.user.city` |
| An element of the array `tags` | `payload.tags` |
| A key that contains a dot, `a.b` | `payload.a\.b`. In a SQL string, write the backslash twice |
| A top-level value that is not an object | `payload.payload` |

For word searches on string leaves, set `spark.indextables.indexing.typemap.<column>` to `text` when you write, which tokenizes them. A search with no path, such as `payload indexquery 'Lisbon'`, and an all-columns search do not look inside the value.

## Limits

- **Top-level columns only.** A Variant nested inside a struct, array or map is refused at write.
- **Spark 4.2 only.** Spark 3.5 fails reads and writes of such a table, naming the column.
- **Search, not SQL extraction.** `variant_get` and related functions are evaluated by Spark, not pushed to the index. Aggregates, sorting and grouping on a Variant path are not pushed either.
- **Not in companions.** A companion build fails on a Variant column unless you exclude it with `EXCLUDE COLUMNS`. In the default, shredded form that Spark 4.2 writes, such a column cannot be read through the companion either. Read it from the source table.
- **Some leaves are not indexed**: binary values, and `NaN` or infinite floats. They are still stored and read back.
