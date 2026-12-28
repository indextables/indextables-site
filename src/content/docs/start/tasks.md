---
title: I want to …
description: "Find the IndexTables guide for getting started, indexing data, running queries and operating tables."
sidebar: { order: 4 }
lid:
  class: authored
---

Find your task and follow the link.

## Decide

| I want to … | Go to |
|---|---|
| understand what this is, without the jargon | [What is IndexTables?](/learn/what-is-indextables/) |
| know when it is the wrong tool | [Why IndexTables](/why/why-indextables/#when-it-is-not) |
| compare it with a search server, Delta Lake, Iceberg, a warehouse or plain Parquet | [Compare](/why/compare/) |
| know how settled it is, and what may change | [Project status](/why/project-status/) |
| see what works today | [Availability](/reference/availability/) |
| choose between a table of its own and an index over my table | [Standalone and companion tables](/concepts/standalone-and-companion/) |
| know what can give wrong or missing rows | [Known limits](/reference/known-limits/) |
| check my Spark version, platform or storage | [Versions and compatibility](/reference/compatibility/) |

## Start

| I want to … | Go to |
|---|---|
| download and install it | [Install](/start/install/) |
| run a first search | [Spark](/start/spark/), [DataFusion](/start/datafusion/) or, experimental, [Polars](/guides/polars/read-tables/) |
| see one table from first write to daily operation | [Search application logs](/guides/examples/search-logs/) |
| let a coding agent use it | [For AI agents](/start/agents/) |

## Put data in

| I want to … | Go to |
|---|---|
| make a column searchable by word | [Choose how columns are indexed](/guides/tables/field-types/) |
| append, replace a day, or replace everything | [Create and write tables](/guides/tables/write/) |
| search a Delta, Iceberg or Parquet table I already have | [Index a table you already have](/guides/companions/overview/) |
| keep that index up to date | [Keep a companion in sync](/guides/companions/sync/) |
| see rows that are not indexed yet | [Rows that are not synced yet](/guides/companions/unsynced-rows/), for Delta |
| write a Delta or Iceberg table and its index in one step | [Dual writes](/guides/companions/dual-write/) |
| write from Python | [PySpark](/guides/tables/write/). [Polars](/guides/polars/read-tables/) can only read in this Alpha |
| write from a stream | [`foreachBatch`](/guides/tables/streaming-source/#limits) |
| change the schema | [Overwrite with `overwriteSchema`](/guides/tables/write/#overwrite) |
| store JSON or Variant values | [Field types](/guides/tables/field-types/) and [Variant columns](/guides/tables/variant/) |

## Ask questions

| I want to … | Go to |
|---|---|
| search for words, phrases or patterns | [IndexQuery](/guides/query/indexquery/) |
| look up an ID, or a range of times or numbers | [Filters](/guides/query/filters/) |
| count, sum or draw a histogram | [Aggregates](/guides/query/aggregates/) |
| look at some rows, or be sure to get every one | [Read modes](/guides/query/read-modes/): every row is the default, `LIMIT` is for a look |
| pass a user's search text safely | [Bind it as a parameter](/start/agents/#pass-search-text-as-a-parameter) |
| use a table by name | [Tables by name](/guides/catalogs/tables-by-name/) |
| search a companion under its source table's name | [Companion lookup catalog](/guides/catalogs/companion-lookup/) |
| read a table as a stream | [Streaming source](/guides/tables/streaming-source/) |

## Run it

| I want to … | Go to |
|---|---|
| get ready for production | [Production checklist](/guides/operations/production-checklist/) |
| fix an error | [Troubleshooting](/guides/operations/troubleshooting/) |
| find out why a query is slow | [Memory, disk and tuning](/guides/operations/memory-and-tuning/#a-query-is-slow) |
| warm the cache before a demo or a shift | [Prewarm](/guides/operations/caches-and-prewarm/#prewarm) |
| run several writers at once | [Concurrent reads and writes](/concepts/concurrency/) |
| take back a write, or go back to a copy | [Undo and recover](/guides/maintenance/undo/) |
| delete old data and free the space | [Drop partitions](/guides/maintenance/overview/#drop-partitions), then [purge](/guides/maintenance/purge/) |
| see how large a table and each column is | [Inspect](/guides/operations/inspect/) |
| set up credentials | [S3](/guides/storage/s3/), [Azure and GCS](/guides/storage/azure-gcs/) or [Unity Catalog](/guides/catalogs/unity-catalog/) |
| answer a security review | [Security and data handling](/guides/storage/security/) |
| move from 0.5.x | [Migrate](/guides/migrate/from-0-5/) |
| report a problem | [What to include](/guides/operations/troubleshooting/#report-a-problem) |
