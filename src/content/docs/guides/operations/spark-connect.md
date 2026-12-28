---
title: Spark Connect
description: What works over Spark Connect, and what a server operator has to configure.
sidebar: { order: 4 }
lid:
  reviewed: aa00f0b
  fingerprint: ba7839382f17
  class: derived
  cites: [SPARK-RD-MODE, SPARK-CAT-DDL-336, SPARK-OPS-CPU-012, CORE-OBS-XPT]
engine: [spark]
---

With Spark Connect the application is a thin client and Spark runs on a server. IndexTables runs entirely on the server, so a client needs no IndexTables jar.

## Server set-up

[Install the two jars](/start/install/#start-spark-with-the-jars) on the server, and give the server the same settings as any Spark application:

```text
spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions
spark.indextables.cache.disk.path=/data/indextables-cache
```

Settings that are read once per process, such as cache locations and the observability plugin, must be in the server's start-up configuration. A client cannot change them. Give keys and tokens there too, [not from a session](/guides/storage/security/#keep-keys-out-of-sparks-plans-and-event-log).

## From a client

```python
from pyspark.sql import SparkSession
spark = SparkSession.builder.remote("sc://connect.example.com:15002").getOrCreate()

events = spark.read.format("indextables").load("s3://my-bucket/events")
events.where("message indexquery 'timeout'").show()

spark.sql("MERGE SPLITS 's3://my-bucket/events'").show()
```

Reads, writes, `indexquery`, tables by name and the SQL commands behave as they do in a classic session.

## Things that differ

- **Exact mode is the default.** Add a `LIMIT` to preview results. If you opt into fast mode, its cap applies to eligible results sent to the client, as it does to `collect()` in a classic session. See [read modes](/guides/query/read-modes/).
- **Cancelling a statement** from the client cancels a running `PROFILE INDEXTABLES CPU`.
- **Query traces need server-side configuration.** If the server does not load the IndexTables Spark plugin, the operator can enable the flush-task transport instead. Trace commands tell the two situations apart, so a client is never told to change a setting it cannot change. See [profiling and traces](/guides/operations/profiling/).
- **`insertInto` protection** against redirected writes applies to Connect clients as well. See [use tables by name](/guides/catalogs/tables-by-name/).
