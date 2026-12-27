---
title: Versions and compatibility
description: Supported Spark, Scala, Java and platform versions, storage backends, and compatibility with tables written by 0.5.x.
sidebar: { order: 5 }
lid:
  reviewed: aa00f0b
  fingerprint: 4dbd7882a20c
  class: derived
  cites: [SPARK-NB-PKG, SPARK-NB-LOAD, CORE-TF-PROT, CORE-STO-LOC, DF-AD-DEP, SPARK-SYNC-DW-010, CORE-BLD-MRG-014, CORE-STO-OP, SPARK-SYNC-DLT, SPARK-SYNC-ICE, CORE-SRD-DLT, CORE-SRD-ICE, CORE-SRD-DEL, CORE-FM-JSON, SPARK-OPS-CPU-012, SPARK-MNT-PRG, CORE-CACHE-L2, CORE-CF-FB]
  docs: [high-level-design.md#Wire compatibility at the latest format]
engine: [spark, datafusion]
---

This page is about IndexTables `0.7.0-alpha.1`, under the Apache License 2.0. The versions in the first table are those it is built and fully tested with.

## Engines

| Engine | Version | How to get it |
|---|---|---|
| Apache Spark | 3.5.9, Scala 2.12 | [Release file](/start/install/) `indextables-spark-3.5_2.12-0.7.0-alpha.1.jar`, with Arrow C Data 12.0.1 |
| Apache Spark | 4.2.0, Scala 2.13 | [Release file](/start/install/) `indextables-spark-4.2_2.13-0.7.0-alpha.1.jar`, with Arrow C Data 19.0.0 |
| Apache DataFusion | 55.2.0 with Arrow 59.3.1, and Rust 1.99.0 or later | [From source](/start/datafusion/), the crate `indextables-datafusion` |
| Polars, experimental | 2.2.0 and no other, with CPython 3.11 to 3.14 | [From source](/guides/polars/read-tables/#install), the Python package `indextables` |

### Other Spark versions

| Apache Spark | State | Jar |
|---|---|---|
| 3.5.9 and 4.2.0 | Fully tested | As above |
| 3.5.3, 3.5.8 and 3.5.10 | A quick check passed: writing, searching, counting, companions of Delta and Parquet, tables by name | The jar for Spark 3.5 |
| 4.2.1 and 4.3.0 | The same quick check passed | The jar for Spark 4.2 |
| 3.5.0 to 3.5.2 | Does not work yet | |
| 4.0 and 4.1 | Does not work yet | |

A version that is not in this table has not been tried. **Databricks has not been tested**: its runtimes contain their own build of Spark, so the table says nothing about them.

With Delta tables, use the Delta version that is made for your Spark version.

[Spark Connect](/guides/operations/spark-connect/) is supported on Spark 3.5.9 and 4.2.0. Spark 4.2 is needed for [Variant columns](/guides/tables/variant/).

## Runtime

| | |
|---|---|
| Java | 17 |
| Python, for PySpark | 3.8 to 3.11 with Spark 3.5; 3.10 or later with Spark 4.2 |
| Linux | x86-64 and ARM64, with glibc 2.28 or later |
| macOS | 11 or later, Intel and Apple Silicon |

A jar that you build yourself works only on the kind of machine that built it.

## Storage

| Backend | Locations | Read | Write |
|---|---|---|---|
| Local file system | `/absolute/path`, `file:///…` | Yes | Yes, but a purge deletes nothing |
| Amazon S3 | `s3://`, `s3a://` | Yes | Yes |
| S3-compatible stores | `s3://`, `s3a://` | Yes | Yes, if the store can create an object only when it does not exist yet (`If-None-Match`) |
| Azure Blob Storage, ADLS | `abfss://`, `abfs://`, `wasbs://`, `wasb://` | Yes | Not in this release |
| Google Cloud Storage | `gs://` | Yes | Not in this release |
| HDFS | | No | No |

## Source formats for companions

| Source | Supported |
|---|---|
| Parquet directories | Yes |
| Delta Lake | Reader version up to 3; deletion vectors; column mapping in `name` and `id` modes |
| Apache Iceberg | Parquet data files; position, equality and Puffin deletes; REST, Glue and Hive Metastore catalogs. [What has been tested](/guides/companions/iceberg/#catalogs) differs by catalog |

## Tables written by 0.5.x

The compatibility baseline is the released IndexTables 0.5.5.

| | |
|---|---|
| Standalone tables written by 0.5.0 to 0.5.5 | Usually read and extended in place. [Check the exceptions](/guides/migrate/from-0-5/#which-tables-carry-over) for legacy JSON checkpoints after `TRUNCATE`, maps keyed by dates or timestamps, structs with a binary member, and tables that need an overwrite before appending |
| Companions of Delta tables and Parquet directories | Usually readable before the recommended [first sync](/guides/migrate/from-0-5/#companions). Delta deletion vectors or column mapping require that sync before reading. Parquet companions with more than one partition column must be built again |
| Companions of Iceberg tables | Refused, for reads and for syncs. [Build them again](/guides/migrate/from-0-5/#companions) at a new location |
| 0.5.0–0.5.4 readers and writers | Stop them before the first write with this release. A 0.5.3 or 0.5.4 append can commit and still report failure, so a retry can duplicate rows |
| Tables whose `partitionBy` changed | Refused. [Copy them with 0.5.5](/guides/migrate/from-0-5/#tables-written-with-two-partitionings) |
| Tables written here, read by 0.5.5 | Subject to the limits below, including recorded row-level deletes, Variant columns and `text_and_string` companions |

Compatibility means the formats, verified with tables written by 0.5.5 and with round trips through a 0.5.5 process. It does not mean identical behavior; deliberate differences are listed in [Migrate from 0.5.x](/guides/migrate/from-0-5/).

While both versions use a table, follow [running both versions against the same tables](/guides/migrate/from-0-5/#running-both-versions-against-the-same-tables).

## Feature availability

See [availability](/reference/availability/), computed from the product's requirements, and the [known limits](/reference/known-limits/).
