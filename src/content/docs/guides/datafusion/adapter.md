---
title: The DataFusion adapter
description: What is pushed down, how scans are partitioned, listing modes, memory and metrics, and what is not there yet.
sidebar: { order: 1 }
lid:
  reviewed: aa00f0b
  fingerprint: 3d82e5c326a2
  class: derived
  cites: [DF-AD-REG, DF-AD-FAC, DF-AD-PROV, DF-AD-PUSH, DF-AD-IQ, DF-AD-IR, DF-AD-AGG, DF-AD-PART, DF-AD-UNIT, DF-AD-MEM, DF-AD-MET, DF-AD-RT, DF-AD-CDC, DF-AD-LIM, DF-AD-ERR]
engine: [datafusion]
---

`indextables-datafusion` is a Rust crate that makes an IndexTables table a DataFusion `TableProvider`. It shares its engine with the Spark binding: the same core reads the same tables. It does not depend on Spark or a JVM.

For a first query, see [Get started with DataFusion](/start/datafusion/).

## What is pushed into the index

| | Pushed |
|---|---|
| Projection | Yes: only requested columns are read |
| Filters: `=`, `IN`, ranges, null tests, `AND`/`OR`/`NOT` | Yes, each reported to DataFusion as exact or inexact |
| `LIKE 'abc%'`, `'%abc'`, `'%abc%'`; `starts_with`, `ends_with`, `contains` | Exact on indexed whole-value strings when the index files support the pattern and it fits the regular expression compile limit |
| `indexquery(col, 'q')`, `indexqueryall('q')` | Yes |
| `LIMIT` | Reaches the scan only when all filters it receives are exact |
| `count`, `sum`, `min`, `max`, with `GROUP BY` columns | Yes, through a physical optimizer rule |
| `avg`, `count(DISTINCT …)`, bucket functions, aggregates over expressions | No: DataFusion computes them |
| Sort and top-N | No |

Filters the index cannot answer exactly stay in DataFusion's plan. General wildcard patterns such as `LIKE '%a%b'`, `ILIKE` and `RLIKE` can require scanning the surviving rows. Even a small `LIMIT` can require reading many rows to find enough matches. A filter on a float or double column that the index answers alone takes `-0.0` and `0.0` as equal, and DataFusion itself does not.

Column names are matched exactly, with their case. DataFusion lowercases unquoted names in SQL, so write `"userId"` in double quotes for a column named `userId`.

Aggregate pushdown is a physical optimizer rule that you install on the session:

```rust
let ctx = SessionContext::new_with_state(install_aggregate_pushdown(builder).build());
```

Without it, queries still work, and aggregates are computed by DataFusion from scanned rows.

## Partitions

A scan is split into DataFusion partitions so that it runs in parallel, and it supports DataFusion's repartitioning to the session's target partition count.

## A provider reads one version

A provider reads the table version it was built at, for as long as it lives. That gives every query in a session the same view of the table. It also means that later commits stay invisible until you build a new provider or run `CREATE EXTERNAL TABLE` again.

To read an older version, pass it to the constructor:

```rust
let provider = IndexTablesProvider::try_new(root, keys, Some(42)).await?;
```

The version's files must still exist: a purge can remove them.

## Listing modes

Before scanning, the adapter needs the list of index files that survive pruning. It can obtain it in two ways, chosen when the provider is built:

| Mode | The file list is produced | Suits |
|---|---|---|
| Collected | While planning, in the planning process | Most tables |
| `ListingMode::Unit` | While executing: each partition lists its own share of the table | Very large tables, and distributed execution where planning should stay light |

```rust
let factory = IndexTablesTableFactory::new(resolver).with_listing_mode(ListingMode::Unit);
```

## The process host

Caches and memory accounting are shared by every session in a process. You [register a process host](/start/datafusion/) once, with a Tokio runtime, a memory pool, warm-up settings and a cache configuration.

`threads` sizes the pool that prepares queries. Queries need a disk cache: name a local directory as above, or pass `CacheConfig::explicitly_disabled()`. The shorter `register_process_host` configures neither, so every scan after it fails during planning. **The first registration of a process counts;** to change the decision, start the program again.

Scans reserve memory from the DataFusion memory pool of the task they run in; long-lived caches reserve from the pool given here. If a reservation is denied, the query fails with a resource error instead of exceeding the limit.

## Settings

A program gives its settings in three places. None of them takes Spark's names, which start with `spark.indextables.`.

**1. The process host**, once: runtime, memory pool, warm-up and disk cache, as above.

**2. The storage key map**, for each table. `IndexTablesProvider::try_new` takes it; the table factory and `try_new_with_resolver` take a function that returns it for a location. The names are Hadoop's:

| Name in the map | Spark's name for the same |
|---|---|
| `fs.s3a.access.key`, `fs.s3a.secret.key`, `fs.s3a.session.token` | `aws.accessKey`, `aws.secretKey`, `aws.sessionToken` |
| `fs.s3a.endpoint.region` | `aws.region` |
| `fs.s3a.endpoint`, `fs.s3a.path.style.access` | `s3.endpoint`, `s3.pathStyleAccess` |
| `fs.azure.account.key` | `azure.accountKey` |
| `fs.gs.auth.service.account.json.keyfile` | `gcp.credentialsFile` |

An empty map uses the default credentials of AWS or Google Cloud. One of Spark's names for a credential, region or endpoint makes the table fail to open, and the error gives the name to use. Any other of Spark's names is ignored with a warning, which a program sees only with a `tracing` subscriber.

**3. The session**: `register_index_query_functions`, called last, `install_aggregate_pushdown`, and the listing mode.

`OPTIONS` in `CREATE EXTERNAL TABLE` is refused, because DataFusion would show credentials in its plans.

## Metrics

Scan nodes report DataFusion metrics, visible with `EXPLAIN ANALYZE`.

## Errors

`core_error_of` returns the IndexTables error inside a `DataFusionError`, and `core_error_kind` its kind, so that code need not parse messages.

## Companions

The adapter reads companion tables, fetching rows from the source Parquet files. Supported filters on columns left out of the index are [tested while reading the source](/guides/query/filters/#companion-tables), and DataFusion re-checks them. The key-map resolver is asked for settings for the source location as well as for the index location. For that reason a companion needs a resolver: use the table factory or `IndexTablesProvider::try_new_with_resolver`. `try_new` takes settings for one location only, and fails on a companion.

## Distributed execution

Behind the crate feature `distributed`, an `IndexTablesCodec` for `datafusion-proto` serialises scan nodes so that a plan can be sent to another process. Credentials are not serialised; the receiving process resolves its own. This has been tested between two processes of the same build, not with Ballista. A `LIMIT` above 4,294,967,295 can return too few rows in a plan that is sent to another process; run such a query in one.

## Apache DataFusion Comet

Behind the feature `comet-contrib`, the crate provides the native half of a Comet contributed scan, built against a pinned Comet version. The JVM half is not available yet, so Spark does not plan IndexTables scans through Comet today.

## Division in a filter

`b <> 0 AND a / b > 1` can fail with a division by zero when the index does not answer `b <> 0`: DataFusion then computes both conditions for the same rows, as it can on any table. Write `a / NULLIF(b, 0) > 1`. A `CASE` around the division does not help.

## Not there yet

- Writes and maintenance. Use Spark.
- A row limit of its own. A query without a `LIMIT` returns every row.
- Pushdown of `avg`, `count(DISTINCT …)`, bucket and expression aggregates, sorts and top-N.
- Ready-made catalog entry sources for Glue, Hive Metastore and Polaris.
