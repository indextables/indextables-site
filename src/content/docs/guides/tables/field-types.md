---
title: Choose how columns are indexed
description: Field kinds, indexing modes, tokenizers and field options, and how to set them when you write.
sidebar: { order: 2 }
lid:
  reviewed: aa00f0b
  fingerprint: 3a608b29ba05
  class: derived
  cites: [CORE-FM-TYPE, CORE-FM-MODE, CORE-FM-TOK, CORE-FM-OPT, CORE-FM-CFG, CORE-FM-APP, CORE-TF-CMT-562, CORE-QRY-IQV-021]
  docs: [core/field-model/field-model-design.md#Indexing modes, core/field-model/field-model-design.md#Tokenizers and token length]
engine: [spark]
---

How a column is indexed decides which questions the index can answer about it. You choose when the table is first written. Later appends can leave the options out and keep the table's choices; an append that asks for a different one fails. Read options never change how existing data was indexed. A full overwrite indexes the table again, so give all the options with it. That is also the way to change a column.

## The one decision that matters most

For each string column, decide whether people will search **inside** it or match it **whole**.

| Index as | Set | Answers | Typical columns |
|---|---|---|---|
| Whole value | `typemap.<column> = string` | `=`, `IN`, ranges, grouping | IDs, status codes, hostnames |
| Words | `typemap.<column> = text` | Words and phrases anywhere in the value | Messages, titles, descriptions |

```python
(df.write.format("indextables")
  .option("spark.indextables.indexing.typemap.message", "text")
  .mode("append")
  .save(root))
```

In Spark SQL, an empty table can say it in the `CREATE TABLE`. The table remembers it, and the first write uses it:

```sql
CREATE TABLE logs.notes (id BIGINT, body STRING) USING indextables
OPTIONS ('spark.indextables.indexing.typemap.body' = 'text')
LOCATION 's3://my-bucket/notes';

INSERT INTO logs.notes VALUES (1, 'the quick fox');
```

For `CREATE TABLE … AS SELECT`, set the option on the session instead, before the statement:

```sql
SET spark.indextables.indexing.typemap.message = text;

CREATE TABLE logs.events USING indextables
LOCATION 's3://my-bucket/events'
AS SELECT * FROM staging.events;

RESET spark.indextables.indexing.typemap.message;
```

A session setting applies to every later write in the session, and a write fails if its data has no column of that name, so reset it afterwards.

## Column types

The field model maps source types to index fields. 

| Column type | Indexed as |
|---|---|
| String | `string`: the whole value as one term |
| Byte, short, int, long | 64-bit integer |
| Float, double | 64-bit float |
| Boolean | Boolean |
| Date, timestamp | Datetime. Searchable to the second; stored and compared to the microsecond |
| Binary | Bytes |
| Struct, array, map | JSON, searchable [by path](/guides/query/indexquery/#nested-columns) such as `metadata.city`. Strings inside are matched whole |
| Variant (Spark 4.2) | JSON for search, plus the original value for exact read-back. See [Variant](/guides/tables/variant/) |
| Decimal | The decimal text. Equality uses the index; ranges and aggregates do not, except on partition columns |

Null, interval and user-defined types are rejected with an error naming the column.

Some values fail the write, with an error naming the column:

- a whole-value string longer than 65,530 bytes. Index long text in `text` mode instead;
- a string longer than 65,530 bytes inside an array, struct, map or `json` column. Shorten it, or write it to a `text` column of its own;
- a date before 1677-09-22 or after 2262-04-11, or a time outside 1677-09-21 00:12:43.145225 to 2262-04-11 23:47:16.854775 UTC, the range the index can hold;
- a binary value, a timestamp without time zone or a Variant inside an array, struct or map; and map keys other than strings, integers and Booleans;
- in `json` mode, text that is not a JSON object; in `ip` mode, text that is not an IP address.

Partition columns are not indexed as fields. Their values are recorded in the transaction log and used to skip whole files. See [partitioning](/guides/tables/partitioning/).

## Indexing modes

Set a mode with `spark.indextables.indexing.typemap.<column>`.

| Mode | For | Effect |
|---|---|---|
| `string` | String | Whole value, one term |
| `text` | String | Tokenized into words |
| `json` | String holding a JSON object | Parsed and searchable [by path](/guides/query/indexquery/#nested-columns) |
| `ip` | String | An IPv4 or IPv6 address, searchable by [range or CIDR block](/guides/query/indexquery/#ip-addresses) |

Companion tables accept further modes designed to keep the index small over long strings. See [companion overview](/guides/companions/overview/).

## Tokenizers

A tokenizer breaks text into the words the index stores. The same tokenizer analyses your query, so the two always agree. Set one with `spark.indextables.indexing.tokenizer.<column>`. Setting a tokenizer other than `raw` on a string column also selects `text` mode.

| Tokenizer | Splits on | Lowercases | Use for |
|---|---|---|---|
| `default` | Anything that is not a letter or digit | Yes | Natural language, log messages |
| `whitespace` | Whitespace only | No | Text where punctuation matters, such as paths or URLs |
| `raw` | Nothing: the whole value is one token | No | Same as `string` mode |

No tokenizer stems words: `connect` does not match `connection`. Use a wildcard (`connect*`) for that.

### Very long words

The index leaves out words of 255 bytes or more. A search for such a word finds nothing. The value itself is stored whole, and `=` on the column still finds the row.

You can set another limit, from 1 to 65,530 bytes, at the first write: for one column with `spark.indextables.indexing.tokenLength.<column>`, or for all with `spark.indextables.indexing.text.maxTokenLength`. A table keeps one limit for each column, and a later write that asks for another one is refused. To change it, write the rows to a new table; an overwrite keeps the limit.

**Never edit the recorded limit** in the table's metadata (`indextables.indexing.tokenLength.<column>`). `column = 'value'` could then miss rows.

## Field options

| Option | Effect |
|---|---|
| `indexing.nonfastfields` | Columns without fast data. Every other column has it, for range filters, sorting and aggregates |
| `indexing.fastfields` | Columns to keep as fast data, also a field of a struct. A column that is not in the list stays fast |
| `indexing.storeonlyfields` | Columns kept for retrieval but not searchable by word. `=` still works |
| `indexing.indexrecordoption.<column>` | What the index records per term: `basic`, `freq` or `position`. Phrase search needs `position` |

`indexing.indexonlyfields`, which 0.5.x jobs used to save space, has no effect: the values are kept, and the write logs a warning. `stored=false` is refused, because the values could not be read back. To avoid a second copy of the data, use a [companion](/guides/companions/overview/).

If a column has the name of an option or a mode, write `indexing.field.<column>.<option>`: for a column named `ip`, set `indexing.field.ip.mode`.

Defaults for all of these are in the [configuration reference](/reference/configuration/).

## Validation

If two concurrent writes establish incompatible indexing settings for the same column, the conflicting commit fails. The error identifies the column and both field signatures.

The whole configuration is checked before any row is written. Every problem is reported in one error, including options that name a column that does not exist or a partition column.

Column names that are empty or begin with `-` or `__ixt_`, a column named `_indexall`, and names that differ only in letter case are refused.
