---
title: Glossary
description: "Look up short explanations of IndexTables terms for indexes, tables, queries and how the system reads data."
sidebar: { order: 3 }
lid:
  reviewed: aa00f0b
  fingerprint: 5b0f3ccfbf52
  class: derived
  cites: [CORE-SF-BUN, CORE-TF-LAYOUT, CORE-CF-MAN, SPARK-RD-MODE, SPARK-RD-IQ, SPARK-CAT-ENT, CORE-CACHE-L2, SPARK-SYNC-WM, SPARK-SYNC-CMD, SPARK-OPS-LINK, SPARK-OPS-PRE, SPARK-DW-ENT, CORE-DW-OUT, CORE-DW-TGT, SPARK-CFG-ACC, CORE-SRD-DEL, CORE-FM-MODE]
---

| Term | Meaning |
|---|---|
| **Acceleration policy** | The setting that decides what Spark does when the index cannot answer a range filter, a null test or an aggregate: compute it, compute it with a warning, or refuse the query. |
| **Aggregate pushdown** | Computing counts, sums, minimums and maximums inside the index instead of returning rows for the engine to add up. |
| **Alpha** | A release for trying things out. Settings, messages and formats can still change. See [project status](/why/project-status/). |
| **Catalog entry** | A name in a catalog that points to a table's location, so a table can be used as `db.table` instead of by path. |
| **Checkpoint** | A compact record of the table's state at one version, so readers need not replay the whole transaction log. |
| **Companion link** | Table properties on a Delta or Iceberg source table that name the root of its companion; the companion's log records the source location it indexes. |
| **Companion table** | An index over an existing Delta, Iceberg or Parquet table. Rows stay in the source files. |
| **Deletion vector** | A Delta or Iceberg record of which rows of a data file are deleted, kept apart from the file. |
| **Dual write** | One write that adds rows to a Delta or Iceberg table and indexes the same files in its companion. The source table commits first, so the companion can trail for a time. |
| **Exact mode** | The default Spark read mode. A plain query returns every matching row. |
| **Fast field** | A column stored in a form the index can read quickly by row, used for filters, sorting and aggregates. |
| **Fast mode** | An opt-in Spark mode for exploration. A plain query without a `LIMIT` returns up to 250 rows by default. Spark refuses joins, subqueries and set operations in fast mode during planning. |
| **Indexing mode** | How a column is indexed, for example as a whole value (`string`) or as words (`text`). |
| **IndexQuery** | The search operator: `column indexquery 'query'`. The query uses a search syntax with terms, phrases and boolean operators. |
| **L2 cache** | The disk cache: index data kept on the local disk of the machine that reads it. It persists across restarts. |
| **Merge** | Combining many small splits into fewer large ones. |
| **Prewarm** | Filling the local cache before queries arrive. |
| **Pushdown** | Handing a filter or aggregate to the index instead of evaluating it in the engine. |
| **Root** | The storage path under which a table's splits and transaction log live. |
| **Snapshot** | The set of splits that make up the table at one version. A query reads one snapshot. |
| **Split** | An immutable index file covering a batch of rows. |
| **Standalone table** | A table whose rows and index are both stored by IndexTables. Upstream documents call this a standard table. |
| **Sync** | Bringing a companion up to date with changes in its source table. |
| **Tokenizer** | The rule that breaks text into searchable words. |
| **Transaction log** | The versioned record, under `_transaction_log/`, of which splits make up the table. |
| **Watermark** | The source version or snapshot a companion was last synced to. Rows that came later are *not synced yet*. |
