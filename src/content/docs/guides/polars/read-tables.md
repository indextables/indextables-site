---
title: Read tables with Polars
description: Scan an IndexTables table from Python as a Polars LazyFrame, filter it, search its text and count matches. Experimental.
sidebar: { order: 1 }
lid:
  reviewed: aa00f0b
  fingerprint: 8c969b97095b
  class: derived
  cites: [PY-HOST, PY-POLARS-READ]
---

The Python package `indextables` reads IndexTables tables into Polars and Arrow. It runs in your Python process, with no Spark and no JVM. It reads tables; write and maintain them with [Spark](/start/spark/).

**Polars support is experimental.** Its interface may change, and it works with **Polars 2.2.0 and no other version**, because the scan depends on an interface that Polars changes between releases.

**The package reads tables; it cannot write them.** Writing from Polars is not in this Alpha. Create, change and maintain tables with [IndexTables for Spark](/start/spark/).

## Install

You need CPython 3.11 to 3.14, a Rust toolchain, `protoc` and [maturin](https://www.maturin.rs). No wheel is published, neither on PyPI nor with the release. Build one from the source of the release:

```bash
git clone --branch v0.7.0-alpha.1 https://github.com/indextables/indextables
cd indextables/python
maturin build --release --out dist
pip install "$(ls dist/indextables-*.whl)[polars,arrow]"
```

The wheel's file name has the version in Python's form, `0.7.0a1`. The `polars` extra installs the Polars version the scan needs. The `arrow` extra installs PyArrow, which only the [Arrow reader](#read-as-arrow) uses. On Linux, build on the oldest system you will install the wheel on: it needs a C library at least as new as the one there.

## Scan a table

```python
import indextables as ixt
import polars as pl

session = ixt.session()

events = ixt.scan_polars("/data/events", session=session)
print(events.collect().height)
```

The examples read a table at `/data/events` with the columns `id`, `day` (the partition column, as text), `service`, `status` and `message` (indexed as text). To make one, run this in Spark SQL:

```sql
CREATE TABLE events (id BIGINT, day STRING, service STRING, status BIGINT, message STRING) USING indextables
  OPTIONS ('spark.indextables.indexing.typemap.message' = 'text')
  PARTITIONED BY (day) LOCATION '/data/events';
INSERT INTO events VALUES (1, '2026-11-01', 'payments', 503, 'connection reset by peer'),
  (2, '2026-11-01', 'search', 200, 'query served');
```

`scan_polars()` returns a `LazyFrame`. It reads the table's log at once and the data when you collect. The location is an absolute local path or an object-store URL. Both local Polars engines work, `in-memory` and `streaming`.

A scan reads one version of the table, however often you collect it: the latest when you call `scan_polars()`, or the one you name with `version=`. Call it again to see later commits.

## Tables in object storage

Name each location and its settings when you create the session. A location inherits nothing from another one.

```python
import os

session = ixt.session(roots={
    "s3://my-bucket/events": {
        "fs.s3a.endpoint.region": "us-east-1",
        "fs.s3a.access.key": os.environ["LAKE_ACCESS_KEY"],
        "fs.s3a.secret.key": os.environ["LAKE_SECRET_KEY"],
    },
})
events = ixt.scan_polars("s3://my-bucket/events", session=session)
```

The settings have the Hadoop names that [Spark uses](/guides/storage/s3/). A misspelled one is an error. S3 and compatible stores, Azure Storage and Google Cloud Storage can be read.

A cloud location without credentials is refused. To use the machine's own, such as an instance profile, write `{"credentials": "default-chain"}`. For credentials that expire, give a function that returns new ones.

## Filter

Use ordinary Polars expressions. The result is always what Polars defines for the expression.

```python
errors = events.filter((pl.col("day") == "2026-11-01") & (pl.col("status") == 503))
```

The index answers what it can, so that the scan skips files and rows, and Polars evaluates the rest. The index can use:

- comparisons, `is_between` and `is_in` between an integer, Boolean, string, date, timestamp or decimal column and literals of the same type;
- `dt.date()` of a timestamp and `dt.year()` of a date or timestamp, compared with a literal;
- `is_null()` and `is_not_null()`;
- `str.starts_with`, `str.ends_with`, and `str.contains` of plain text;
- `&`, `|` and `~` of these.

Filters on floating-point or nested columns, arithmetic, regular expressions and Python functions work too, but Polars evaluates them over the rows that are read. Put a filter that the index can use beside them. A filter that calls a Python function, such as `map_elements`, also needs the package `cloudpickle`, which the extra does not install.

Compare a partition column itself. `pl.col("day") >= "2026-11-01"` skips files; `pl.col("day").str.to_date() >= …` reads them all.

## Search text

Give the search to the scan. `indexquery(column, text)` searches one column, `indexqueryall(text)` every indexed text column.

```python
resets = ixt.scan_polars(
    "/data/events", query=ixt.indexquery("message", '"connection reset"'), session=session)

payments = resets.filter(pl.col("service") == "payments")
```

The text is in the [IndexQuery language](/guides/query/indexquery/). It cannot search a partition column; use `filter()` for that. A search is not a Polars expression, so `filter()` refuses it, and `|` cannot combine it with one. A search that the index cannot answer exactly raises an error when you create the scan.

## Count

```python
ixt.count_rows("/data/events", session=session)
ixt.count_rows("/data/events", query=ixt.indexquery("message", "reset"), session=session)
```

Without a query, the count uses the table's log and opens each index file whose row count is missing from it. With a query, the matches are counted in the index. For the rows of a Polars filter, use `select(pl.len())`.

## Aggregate from the index

Use `ixt.aggregate()` for supported counts, sums, minima, maxima and means, with optional grouping. It computes the answer from the index and returns a Polars DataFrame.

```python
stats = ixt.aggregate(
    "/data/events",
    group_by="service",
    aggs={"events": "count", "worst": "max(status)"},
    session=session,
)
print(stats.sort("service"))
```

Omit `group_by` to aggregate over the whole table. `query=` takes a text search, and `filter=` a Polars expression such as `pl.col("day") == "2026-11-01"`:

```python
resets = ixt.aggregate(
    "/data/events",
    aggs={"events": "count"},
    query=ixt.indexquery("message", "reset"),
    filter=pl.col("day") == "2026-11-01",
    session=session,
)
```

**Why a separate call?** Polars does not tell a scan that it will aggregate, so `events.group_by(…)` reads the columns of every row. How Polars could pass an aggregate to a scan is discussed in [Polars issue 31778](https://github.com/pola-rs/polars/issues/31778).

The answer is exact, or the call raises `UnsupportedError`. It is refused for:

- grouping by, or the minimum or maximum of, a `text` column, a struct, list or map, or a decimal that is not a partition column;
- `sum` and `mean` of anything but integer and floating-point columns;
- a column that some files of the table lack, for example after it was added, or that was written without [fast data](/guides/tables/field-types/);
- a filter that the index cannot answer alone.

Use `group_by` on a scan there. The values are those of Spark SQL: the `sum` of no values is null and not 0, and `max` of a column with a NaN is NaN.

## Read as Arrow

`open_reader()` takes the arguments of `scan_polars()` and needs no Polars. It returns Arrow record batches, and reads Map and Variant columns too.

```python
with ixt.open_reader("/data/events", columns=["id", "service"]) as reader:
    print(sum(batch.num_rows for batch in reader))
```

Read it to the end or close it. A reader that was started holds memory and threads. The same goes for `collect_batches()`: Polars 2.2.0 keeps the memory of one that you stopped until Python next calls Polars.

## Memory, disk and threads

The first session or scan of a process starts it with default limits. To choose others, call `register_host()` at the start of the program:

```python
ixt.register_host(native_ceiling=2 << 30, worker_cap=4)
```

- `native_ceiling` is the most memory that scans and caches hold, in bytes. Results you keep do not count. A scan that needs more fails with `ResourceExhaustedError`.
- `worker_cap` is the most threads of each kind.
- `l2_root` and `l2_bytes` are the directory and size of the disk cache, and `l2_disabled=True` turns it off.

`help(ixt.register_host)` lists all settings and their defaults. They hold until the process ends; in a notebook, restart the kernel to change them. Without a call, scans and caches share 512 MiB.

`session.reports.latest` tells how the last collection went: who evaluated the filter, how many rows and storage requests it took, and how much memory.

## Good to know

- **Keep the handle of `collect(background=True)`** until its query has ended, also after `cancel()`. Polars 2.2.0 aborts the whole Python process when the handle of a running query is dropped, whatever the source of the frame is.
- **A forked process** cannot use the package that its parent started. Use the `spawn` start method of `multiprocessing`.
- **If a table is deleted and another is created at the same path**, a process that read the old one can return its rows for up to an hour. `ixt.clear_cache("/data/events")` makes the next scan read the log again.

## Not supported

- Writing, deleting and table maintenance. Use Spark for them.
- [Companion tables](/guides/companions/overview/). The scan raises `UnsupportedError`.
- Map and Variant columns in Polars. Leave them out with `columns=`, or use `open_reader()`.
- Index pushdown of Polars `group_by` and sorts on a lazy scan. Polars computes them over the scanned rows. Use [`ixt.aggregate()`](#aggregate-from-the-index) instead.
- The index for regular expressions, for patterns that ignore case, and for a text search inside a Polars filter.
- Free-threaded Python.
