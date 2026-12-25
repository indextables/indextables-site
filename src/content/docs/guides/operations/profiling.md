---
title: Profiling and traces
description: The aggregate profiler, per-query traces and CPU profiles. Output columns and span names are still changing upstream.
sidebar: { order: 3 }
status: changing
lid:
  reviewed: 0b30cc4
  fingerprint: 5b8d64f5e8a7
  class: derived
  cites: [SPARK-OPS-PROF, SPARK-OPS-TRACE, SPARK-OPS-CPU, CORE-OBS-AGG, CORE-OBS-XPT, SPARK-CFG-OBS]
engine: [spark]
---

IndexTables can report where time goes: across the cluster in aggregate, for one query, and by CPU stack. The commands are settled; the columns and rows they return can still change.

## Aggregate profiler

The aggregate profiler accumulates timings for storage, search, index building and the Spark binding, plus cache counters, per process.

```sql
DESCRIBE INDEXTABLES PROFILER;
DESCRIBE INDEXTABLES PROFILER CACHE;
RESET INDEXTABLES PROFILER;
DISABLE INDEXTABLES PROFILER;
ENABLE INDEXTABLES PROFILER;
```

## Per-query traces

Load the IndexTables plugin when the application starts:

```text
spark.plugins=io.indextables.spark.IndexTablesPlugin
```

Then turn collection on in the session whose queries you want to trace:

```sql
SET spark.indextables.observability.collect = true;
```

```sql
SHOW INDEXTABLES TRACES;
DESCRIBE INDEXTABLES PROFILE FOR LAST QUERY;
DESCRIBE INDEXTABLES PROFILE FOR QUERY 12 BY EXECUTOR;
EXPORT INDEXTABLES TRACE FOR QUERY 12 TO 's3://my-bucket/traces/q12.json';
```

`SHOW INDEXTABLES TRACES` lists what is kept, newest first. A query ID is Spark's SQL execution ID, as in the SQL tab of the Spark UI: write the number (`12`) or the quoted form the list shows (`'sql:12'`, or `'job:<uuid>'` for a background job). A profile shows where the query's time went, by category, and its requests to storage; `BY EXECUTOR` splits it by executor. Without `TO`, `EXPORT` writes under `observability.output.root` and returns the path. The driver keeps a limited number of traces for a limited time; the limits are the `observability.store.*` settings. You can see your own traces only.

A trace covers the driver and the executors that took part in the query, in one file, in Chrome Trace Event format, which opens in Perfetto and similar viewers.

Query text and literal values are left out of traces unless the session sets `observability.collect.literals`.

### When there is no trace

`DESCRIBE INDEXTABLES PROFILE` and `EXPORT INDEXTABLES TRACE` do not fail when a query has no trace. They return a `status` and a `reason`:

| Status or reason | Meaning | What to do |
|---|---|---|
| `not_requested` | Collection was off when the query ran | Turn on `observability.collect` and run it again |
| `plugin_not_loaded` | The application has neither the plugin nor the alternative transport | Set one of them at application start |
| `plugin_unavailable` | The same, seen from a Spark Connect client | Ask the server's operator to set one |
| `transport_unavailable` | The [alternative transport](#where-the-plugin-cannot-be-loaded) did not start in time. Collection is off until the application restarts | Restart the application; if it happens again, raise `observability.transport.finalDrainMs` |
| `store_full` | The driver had no room for another trace | Raise the `observability.store.*` limits, or trace fewer queries |
| `evicted`, `unknown` | The trace is no longer kept, or is not yours | Run the query again |

A row marked `partial` belongs to an operation that lost detail because a buffer was full. Its totals can still be complete. An executor that was lost before it handed over its records is reported as `lost`. With the alternative transport, raise `observability.transport.flushTasks.executorBufferSize`.

## CPU profiles

```sql
PROFILE INDEXTABLES CPU FOR 30 SECONDS;
PROFILE INDEXTABLES CPU FOR 30 SECONDS ON EXECUTORS (1, 2);
```

Samples native stacks on the driver and executors and writes folded stacks and flame graphs. The result gives each file's path. This needs the plugin or the alternative transport below, but not `observability.collect`.

## OpenTelemetry

Spans can be exported over OTLP. Configure `observability.otlp.endpoint` and `observability.otlp.sampleRatio` at application start. Export sampling is independent of per-query collection.

## Where the plugin cannot be loaded

On a Spark Connect server or a managed platform that does not let you set `spark.plugins`, the operator can enable an alternative transport at application start:

```text
spark.indextables.observability.transport.flushTasks.enabled=true
```

It collects the same traces with short extra Spark jobs after a query ends. They appear in the Spark UI. Each executor holds the records in memory until then. All collected queries of one executor share `observability.transport.flushTasks.executorBufferSize`, 64 MiB unless you set it; when it is full, detail is lost. The records must also fit into `spark.driver.maxResultSize`: if that is very small, no records arrive, and a warning names the settings to raise. Setting either key in a session has no effect.

The plugin is preferred where it can be loaded, and is used when both are set. See [Spark Connect](/guides/operations/spark-connect/).

## Error backtraces

`observability.errorBacktraces.enabled` adds native stack frames to error cause chains. Set it in the Spark configuration at start-up.
