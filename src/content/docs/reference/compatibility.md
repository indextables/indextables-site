---
title: Versions and compatibility
description: Supported Spark, Scala, Java and platform versions, storage backends, and compatibility with tables written by 0.5.x.
sidebar: { order: 5 }
lid:
  reviewed: 03d51a0
  fingerprint: 136fbb401b88
  class: derived
  cites: [SPARK-NB-PKG, SPARK-NB-LOAD, CORE-TF-PROT, CORE-STO-LOC, DF-AD-DEP, SPARK-SYNC-DW-010, CORE-BLD-MRG-014, CORE-STO-OP, SPARK-SYNC-DLT, SPARK-SYNC-ICE, CORE-SRD-DLT, CORE-SRD-ICE, CORE-SRD-DEL, CORE-FM-JSON, SPARK-OPS-CPU-012, SPARK-MNT-PRG, CORE-CACHE-L2, CORE-CF-FB]
  docs: [high-level-design.md#Wire compatibility at the latest format]
engine: [spark, datafusion]
---

IndexTables is at version `0.1.0-SNAPSHOT`, under the Apache License 2.0. The versions below are those the build pins and tests.

## Engines

| Engine | Version | Artifact |
|---|---|---|
| Apache Spark | 3.5.9, Scala 2.12 | `io.indextables:indextables-spark-3.5_2.12` |
| Apache Spark | 4.2.0, Scala 2.13 | `io.indextables:indextables-spark-4.2_2.13` |
| Apache DataFusion | 55.2.0, with Rust 1.99.0 or later | `indextables-datafusion` |

[Spark Connect](/guides/operations/spark-connect/) is supported on both Spark versions. Spark 4.2 is needed for [Variant columns](/guides/tables/variant/).

## Runtime

| | |
|---|---|
| Java | 17 |
| Operating systems | Linux and macOS |
| Architectures | `x86_64` and `aarch64` |

## Storage

| Backend | Locations | Read | Write |
|---|---|---|---|
| Local file system | `/absolute/path`, `file:///…` | Yes | Yes |
| S3 and S3-compatible | `s3://`, `s3a://` | Yes | Yes |
| Azure Blob Storage, ADLS | `abfss://`, `abfs://`, `wasbs://`, `wasb://` | Yes | Planned |
| Google Cloud Storage | `gs://` | Yes | Planned |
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
| Tables written by 0.5.5 | Read and extended in place |
| Tables in the 0.5.4 form | Read and extended. Concurrent writers using the 0.5.4 commit scheme are not supported |
| Older protocols; JSON or Parquet checkpoints | Not supported |
| Tables written here, read by 0.5.5 | Subject to the limits below, including recorded row-level deletes, Variant columns and `text_and_string` companions |

Compatibility means the formats, verified with tables written by 0.5.5 and with round trips through a 0.5.5 process. It does not mean identical behavior; deliberate differences are listed in [Migrate from 0.5.x](/guides/migrate/from-0-5/).

While both versions use a table, follow [running both versions against the same tables](/guides/migrate/from-0-5/#running-both-versions-against-the-same-tables).

## Feature availability

See [availability](/reference/availability/), computed from the product's requirements.
