---
title: Compare with other ways to search
description: How search servers, Delta Lake and Iceberg, warehouse search indexes and plain Parquet find rows, what each does better than IndexTables, and when to choose each of them.
sidebar: { order: 2 }
lid:
  reviewed: 532725d
  fingerprint: fc9059ed9d2e
  class: authored
  cites: [SPARK-RD-IQ, SPARK-RD-FLT, SPARK-RD-AGG, SPARK-SYNC-CMD, SPARK-SYNC-WM, SPARK-WR-MODE, SPARK-WR-CMT, SPARK-MNT-MRG, SPARK-MNT-PRG, CORE-SRCH-CMP, CORE-STO-OP, CORE-TF-CMT, CORE-LOG-SNAP, CORE-LOG-PRUNE, CORE-CACHE-L2, CORE-QRY-PAT, DF-AD-PROV, DF-AD-PUSH]
engine: [spark, datafusion]
---

There are several ways to find a few rows in a large table. This page says how each one works, what you have to run for it, and which to choose for which task. Some of the answers are "not IndexTables".

- **No speed figures.** This site publishes no measurements of the current version yet. Until then this page says what a mechanism implies, not which system is faster.
- **Sources.** What is said about another product comes from its own documentation. The footnotes give each page and the date it was read. Products change, so follow the link before you decide.

## Choose by task

| Your task | Look first at |
|---|---|
| Read, join or add up most of a table | Delta Lake, Iceberg or Parquet, scanned. An index does not help a query that reads everything |
| Give a product a search box, with the best match first | A search server. It scores its matches; IndexTables does not |
| Answer many small searches at once, all day, for end users | A search server. Its nodes are already running, and replicas add capacity |
| Find a row about a second after it was written | A search server |
| Update, delete or merge single rows | Delta Lake or Iceberg. Add a companion index if you also search the table |
| Look up one or two columns, and you may choose how the table is laid out | Delta Lake or Iceberg, clustered by those columns. There is no index to build or store |
| Search text in a table that already lives in BigQuery, Snowflake or Databricks | The search index of that warehouse. It maintains itself |
| Search words, exact values and ranges in a large Delta, Iceberg or Parquet table, from Spark or DataFusion | An IndexTables [companion](/guides/companions/overview/). The table stays as it is |
| Keep logs, events or documents that are mainly searched, on object storage, for Spark or DataFusion | An IndexTables [standalone table](/guides/tables/write/) |
| Search a small table | What you have. A scan of a small table is little work |

## Compare by mechanism

| | What the lookup finds | Where the data lives | What runs all the time | When new rows are found |
|---|---|---|---|---|
| **IndexTables** | Rows | Object storage or local disk | Nothing. Spark or DataFusion runs when you query | Standalone: after the commit. Companion: after the next sync, or with a [dual write](/guides/companions/dual-write/). For a Delta source, a read can [include newer rows](/guides/companions/unsynced-rows/) from the source's files |
| **Search servers** | Documents, with a score | The nodes of a cluster; some set-ups also use object storage | The cluster, or a service that runs it for you | After the next refresh, by default every second on an index in use |
| **Delta Lake, Iceberg** | Files that may hold a match | Object storage | Nothing | After the commit |
| **Warehouse search indexes** | Files that may hold a match | The warehouse's own tables | A service that maintains the index | At once. The query scans what the index does not cover yet |
| **Plain Parquet with Spark** | Parts of files that may hold a match | Wherever the files are | Nothing | When Spark reads the new files |

The first column matters most. A system that finds *files* still reads and filters each file it cannot rule out. That works well when matching rows sit together in few files, and badly when they are spread over most of them. A system that finds *rows* or *documents* goes to the matches directly, but that index has to be built, stored and kept up to date.

## How IndexTables works

**How it finds rows.** The transaction log rules out index files by partition and by value ranges. The index in each remaining file gives the positions of the matching rows. Counts and totals can come from the index without reading rows.

**What it costs.**

- *Compute when you write.* Building an index takes more work than writing the same rows as Parquet, most of all for text columns.
- *Storage.* A companion adds its index to the table you have. A standalone table stores the rows and the index.
- *Upkeep.* You schedule [merges and purges](/guides/maintenance/overview/), and a [sync](/guides/companions/sync/) for each companion. No service does it for you.
- *Compute when you query.* Each query uses your Spark or DataFusion resources, and a local [disk cache](/guides/operations/caches-and-prewarm/) if you set one up.

## Search servers

Elasticsearch and OpenSearch.

**How it finds rows.** An inverted index maps each word to the documents that contain it.[^os-intro] An index is split into shards, and each shard is a Lucene index.[^es-shards] [^os-intro] Matches are scored, by default with BM25.[^es-sim] [^os-concepts]

**Where the data lives.** You send documents to an index,[^es-index] whose shards are spread over the nodes of the cluster.[^es-shards] Object storage can hold part or all of it: both offer read-only searchable snapshots, which nodes fetch and cache,[^es-snap] [^os-snap] OpenSearch can copy its segments to remote storage,[^os-remote] and Elastic's serverless service separates storage from compute.[^es-serverless]

**What runs all the time.** A cluster of nodes, which you or a provider operate. With Elastic's serverless service you manage no nodes.[^es-serverless]

**When new rows are found.** After a refresh. By default this happens every second on an index that was searched in the last 30 seconds.[^es-nrt] [^os-refresh] If your data starts in a lakehouse table, add the delay of the pipeline that copies it.

**Better than IndexTables at:**

- ranking by relevance, and matching words with typing mistakes;[^es-fuzzy] [^os-fulltext]
- answering many small requests, because the nodes are already running and replicas add capacity for reads;[^es-shards]
- making a new document searchable quickly;
- changing one document at a time.[^es-update] [^os-update]

**Choose it when** search is a feature that people use directly, when the order of results matters, or when an application needs answers without a query engine in between.

Both can also combine indexes in a query: Elasticsearch with `LOOKUP JOIN`,[^es-join] OpenSearch with `join`.[^os-join] IndexTables leaves joins to Spark or DataFusion, so a search can be joined with any table the engine reads.

## Delta Lake and Iceberg

This is about the table formats alone, without a companion index.

**How it finds rows.** The table's metadata holds the smallest and largest value of columns in each file. A query skips the files whose range cannot match.[^delta-opt] [^ice-perf] This helps most when the table is laid out by the filtered columns: with Z-order or liquid clustering in Delta,[^delta-opt] [^delta-cluster] or partitions and sorted data in Iceberg. Iceberg can also ask for Parquet Bloom filters on chosen columns,[^ice-config] which rule out parts of files for exact values.[^parquet-bloom] Ranges of values cannot rule out files in a search for a word inside a text.[^dbx-skipping]

**Where the data lives.** In data files on your own object storage.

**What runs all the time.** Nothing. You run compaction and clustering jobs when you need them.

**When new rows are found.** After the commit. Readers see a consistent snapshot.[^delta-concurrency] [^ice-reliability]

**Better than IndexTables at:**

- queries that read much of a table;
- row-level `UPDATE`, `DELETE` and `MERGE`;[^delta-intro] [^ice-writes]
- reading an older version of the table from Spark;[^delta-intro] [^ice-queries]
- use from many engines;[^delta-intro] [^ice-engines]
- low upkeep: there is no second structure to build, store or sync.

**Choose it when** you mostly scan, or when your lookups use a few columns that you can cluster by. You do not have to give it up to use IndexTables: a companion indexes the table and leaves it where it is.

## Warehouse search indexes

BigQuery search indexes, Snowflake search optimization, and Databricks search optimization.

**How it finds rows.** The index points to files, which the warehouse then scans. BigQuery maps each token to the files that contain it.[^bq-index] Snowflake records which values may be in each micro-partition.[^sf-search] Databricks skips files that cannot contain the word or substring.[^dbx-search]

**Where the data lives.** In tables the warehouse manages. BigQuery cannot index an external table.[^bq-intro] Snowflake can also optimize Iceberg tables.[^sf-enable] Databricks needs a Unity Catalog managed table.[^dbx-search]

**What runs all the time.** A service of the provider keeps the index up to date. You start nothing, but its storage and, depending on product and size, its compute are billed.[^bq-intro] [^sf-cost] [^dbx-search]

**When new rows are found.** At once. While the index catches up, results stay complete and the query scans more.[^bq-index] [^sf-search] [^dbx-search] An IndexTables companion is different: until the next sync, new rows are missing from its results and deleted rows can still appear. For a Delta source you can turn on [reading the later changes](/guides/companions/unsynced-rows/); most counts and sums then need a sync first.

**Better than IndexTables at:**

- upkeep: no merge, purge or sync to schedule;
- complete results between index updates, compared with a companion;
- substring search inside long text, in Snowflake and Databricks.[^sf-search] [^dbx-search] IndexTables answers `LIKE '%…%'` from the index only on columns indexed as whole values.

**Choose it when** the data already lives in that warehouse and you query it there. Check the conditions first. For example, BigQuery fills no index for a table under 10 GB,[^bq-index] Snowflake needs its Enterprise Edition,[^sf-search] and Databricks needs Databricks Runtime 19.[^dbx-search]

## Plain Parquet with Spark

A directory of Parquet files with no table format on top.

**How it finds rows.** Spark hands filters to the Parquet reader.[^spark-parquet] The files hold the smallest and largest values for parts of a file, down to single pages.[^parquet-page] They can also hold Bloom filters, if the writer was told to add them.[^spark-options] [^parquet-bloom] The page index makes lookups efficient on the column the data is sorted by. An index over unsorted columns is not one of its goals.[^parquet-page]

**Where the data lives.** Wherever Spark can read files.

**What runs all the time.** Nothing.

**When new rows are found.** When Spark reads the new files. Spark caches file metadata, so a table that another tool changed may need a refresh.[^spark-parquet]

**Better than IndexTables at:**

- simplicity: files, and nothing to maintain;
- use by many other data tools;[^spark-parquet]
- queries that read much of the data.

**Choose it when** the data is small, is mostly read as a whole, or is sorted by the one column you look up. If it must stay plain Parquet and you need to search it, a [Parquet companion](/guides/companions/parquet/) can index it.

## When IndexTables is the wrong choice

- **You read most of the table.** Use a columnar scan.
- **You need ranked results,** highlighting, stemming, or matching that forgives typing mistakes. IndexTables finds the rows that match, in no order of relevance.
- **You search by meaning,** with vectors. IndexTables has no vector index.
- **People wait for each answer at high volume.** Every search runs as a Spark or DataFusion query, with that engine's planning and scheduling.
- **Rows must be searchable the moment they are written.** A standalone table shows them after a commit, and many small commits make many small files. A companion shows them after a sync; a Delta companion can read them from the source before that, without the index.
- **You change single rows** in a standalone table. It has no `UPDATE`, `DELETE` or `MERGE INTO`; you [replace whole partitions](/guides/tables/write/#change-or-delete-rows).
- **Your engine is neither Spark nor DataFusion.** Only an experimental Python package for [Polars](/guides/polars/read-tables/) reads the index besides them.
- **You must write to Azure or Google Cloud Storage, or use HDFS.** This release only reads from Azure and GCS. HDFS is not supported.
- **You cannot schedule upkeep.** Merges, purges and syncs are yours to run.
- **You need software that has settled.** The current release is an alpha. Read the [project status](/why/project-status/) and the [known limits](/reference/known-limits/).

## Use them together

These choices do not exclude each other. A common arrangement keeps a Delta or Iceberg table as the source of truth, scans it for reports, and adds a companion for searches. A search server can still serve the recent data that end users look at.

## Where next

- [Why IndexTables](/why/why-indextables/), for the problem it solves.
- [Standalone and companion tables](/concepts/standalone-and-companion/), to choose between the two kinds.
- [Availability](/reference/availability/), for what works today.

[^os-intro]: OpenSearch, [Introduction to OpenSearch](https://docs.opensearch.org/latest/getting-started/intro/), read 2026-12-22.
[^os-concepts]: OpenSearch, [Concepts](https://docs.opensearch.org/latest/getting-started/concepts/), read 2026-12-22.
[^os-fulltext]: OpenSearch, [Full-text queries](https://docs.opensearch.org/latest/query-dsl/full-text/index/), read 2026-12-22.
[^os-snap]: OpenSearch, [Searchable snapshots](https://docs.opensearch.org/latest/tuning-your-cluster/availability-and-recovery/snapshots/searchable_snapshot/), read 2026-12-22.
[^os-remote]: OpenSearch, [Remote-backed storage](https://docs.opensearch.org/latest/tuning-your-cluster/availability-and-recovery/remote-store/index/), read 2026-12-22.
[^os-refresh]: OpenSearch, [Refresh Index API](https://docs.opensearch.org/latest/api-reference/index-apis/refresh/), read 2026-12-22.
[^os-update]: OpenSearch, [Update Document API](https://docs.opensearch.org/latest/api-reference/document-apis/update-document/), read 2026-12-22.
[^os-join]: OpenSearch, [join command](https://docs.opensearch.org/latest/sql-and-ppl/ppl/commands/join/), read 2026-12-22.
[^es-index]: Elastic, [Elasticsearch index fundamentals](https://www.elastic.co/docs/manage-data/data-store/index-basics), read 2026-12-22.
[^es-shards]: Elastic, [Clusters, nodes, and shards](https://www.elastic.co/docs/deploy-manage/distributed-architecture/clusters-nodes-shards), read 2026-12-22.
[^es-sim]: Elastic, [Similarity settings](https://www.elastic.co/docs/reference/elasticsearch/index-settings/similarity), read 2026-12-22.
[^es-snap]: Elastic, [Searchable snapshots](https://www.elastic.co/docs/deploy-manage/tools/snapshot-and-restore/searchable-snapshots), read 2026-12-22.
[^es-serverless]: Elastic, [Elastic Cloud Serverless](https://www.elastic.co/docs/deploy-manage/deploy/elastic-cloud/serverless), read 2026-12-22.
[^es-nrt]: Elastic, [Near real-time search](https://www.elastic.co/docs/manage-data/data-store/near-real-time-search), read 2026-12-22.
[^es-fuzzy]: Elastic, [Fuzzy query](https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-fuzzy-query), read 2026-12-22.
[^es-update]: Elastic, [Update a document](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/update-document), read 2026-12-22.
[^es-join]: Elastic, [Join data with LOOKUP JOIN](https://www.elastic.co/docs/reference/query-languages/esql/esql-lookup-join), read 2026-12-22.
[^delta-intro]: Delta Lake, [Welcome to the Delta Lake documentation](https://docs.delta.io/), read 2026-12-22.
[^delta-opt]: Delta Lake, [Optimizations](https://docs.delta.io/optimizations-oss/), read 2026-12-22.
[^delta-cluster]: Delta Lake, [Use liquid clustering](https://docs.delta.io/delta-clustering/), read 2026-12-22.
[^delta-concurrency]: Delta Lake, [Concurrency control](https://docs.delta.io/concurrency-control/), read 2026-12-22.
[^ice-perf]: Apache Iceberg, [Performance](https://iceberg.apache.org/docs/latest/performance/), read 2026-12-22.
[^ice-config]: Apache Iceberg, [Configuration](https://iceberg.apache.org/docs/latest/configuration/), read 2026-12-22.
[^ice-reliability]: Apache Iceberg, [Reliability](https://iceberg.apache.org/docs/latest/reliability/), read 2026-12-22.
[^ice-writes]: Apache Iceberg, [Spark writes](https://iceberg.apache.org/docs/latest/spark-writes/), read 2026-12-22.
[^ice-queries]: Apache Iceberg, [Spark queries](https://iceberg.apache.org/docs/latest/spark-queries/), read 2026-12-22.
[^ice-engines]: Apache Iceberg, [Multi-engine support](https://iceberg.apache.org/multi-engine-support/), read 2026-12-22.
[^bq-intro]: Google Cloud, [Introduction to search in BigQuery](https://docs.cloud.google.com/bigquery/docs/search-intro), read 2026-12-22.
[^bq-index]: Google Cloud, [Manage search indexes](https://docs.cloud.google.com/bigquery/docs/search-index), read 2026-12-22.
[^sf-search]: Snowflake, [Search optimization service](https://docs.snowflake.com/en/user-guide/search-optimization-service), read 2026-12-22.
[^sf-enable]: Snowflake, [Enabling and disabling search optimization](https://docs.snowflake.com/en/user-guide/search-optimization/enabling), read 2026-12-22.
[^sf-cost]: Snowflake, [Search optimization cost estimation and management](https://docs.snowflake.com/en/user-guide/search-optimization/cost-estimation), read 2026-12-22.
[^dbx-search]: Databricks, [Search optimization for Unity Catalog managed tables](https://docs.databricks.com/aws/en/optimizations/search-optimization), read 2026-12-22.
[^dbx-skipping]: Databricks, [Data skipping](https://docs.databricks.com/aws/en/tables/data-skipping), read 2026-12-22.
[^parquet-bloom]: Apache Parquet, [Bloom Filter](https://parquet.apache.org/docs/file-format/bloomfilter/), read 2026-12-22.
[^parquet-page]: Apache Parquet, [Page Index](https://parquet.apache.org/docs/file-format/pageindex/), read 2026-12-22.
[^spark-parquet]: Apache Spark, [Parquet Files](https://spark.apache.org/docs/latest/sql-data-sources-parquet.html), read 2026-12-22.
[^spark-options]: Apache Spark, [Generic Load/Save Functions](https://spark.apache.org/docs/latest/sql-data-sources-load-save-functions.html), read 2026-12-22.
