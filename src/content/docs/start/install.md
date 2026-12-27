---
title: Install
description: Download the release, check it, and start Spark with it. Supported versions, and how to build from source.
sidebar: { order: 1 }
lid:
  reviewed: aa00f0b
  fingerprint: 76c06d724b2e
  class: derived
  cites: [SPARK-NB-PKG, SPARK-NB-LOAD, DF-AD-DEP, SPARK-OPS-GRAM, SPARK-RD-IQ, CORE-TF-PROT, SPARK-CFG-CORE-610, SPARK-CFG-SRC-016]
engine: [spark, datafusion]
---

The release is `0.7.0-alpha.1`. It is an alpha: use it with data that you can create again, and read the [known limits](/reference/known-limits/) before you rely on a result. The [project status](/why/project-status/) says what may change.

It is published [on GitHub](https://github.com/indextables/indextables/releases/tag/v0.7.0-alpha.1) only. There is no Maven, PyPI or crates.io package.

## What you need

- Linux (x86-64 or ARM64, glibc 2.28 or later) or macOS 11 or later (Intel or Apple Silicon).
- Java 17.
- Spark 3.5.9 or 4.2.0, the two versions that are fully tested. A quick check also passed on 3.5.3, 3.5.8, 3.5.10, 4.2.1 and 4.3.0. **Spark 3.5.0 to 3.5.2, 4.0 and 4.1 do not work yet**, and Databricks has not been tested. See [Spark versions](/reference/compatibility/#other-spark-versions). For PySpark, Python 3.8 to 3.11 with Spark 3.5, or 3.10 or later with Spark 4.2.
- Two jars, on the driver and on every executor:

| | Spark 4.2 | Spark 3.5 |
|---|---|---|
| IndexTables, from the release | `indextables-spark-4.2_2.13-0.7.0-alpha.1.jar` | `indextables-spark-3.5_2.12-0.7.0-alpha.1.jar` |
| Arrow C Data, from Maven Central | `arrow-c-data-19.0.0.jar` | `arrow-c-data-12.0.1.jar` |

These IndexTables jars work on all four kinds of machines. A jar with a platform in its name, such as `linux-x86_64`, is smaller and works on that one only.

## Download

In an empty folder, for Spark 4.2:

```bash
python3 -m venv venv && source venv/bin/activate
pip install pyspark==4.2.0
release=https://github.com/indextables/indextables/releases/download/v0.7.0-alpha.1
curl -fLO $release/indextables-spark-4.2_2.13-0.7.0-alpha.1.jar
curl -fLO $release/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS   # on macOS: shasum -a 256 --check --ignore-missing SHA256SUMS
curl -fO https://repo1.maven.org/maven2/org/apache/arrow/arrow-c-data/19.0.0/arrow-c-data-19.0.0.jar
```

For Spark 3.5:

```bash
python3 -m venv venv && source venv/bin/activate
pip install pyspark==3.5.9
release=https://github.com/indextables/indextables/releases/download/v0.7.0-alpha.1
curl -fLO $release/indextables-spark-3.5_2.12-0.7.0-alpha.1.jar
curl -fLO $release/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS   # on macOS: shasum -a 256 --check --ignore-missing SHA256SUMS
curl -fO https://repo1.maven.org/maven2/org/apache/arrow/arrow-c-data/12.0.1/arrow-c-data-12.0.1.jar
```

The checksum line must say `OK` for the jar. You need no `pip install` if you use a Spark distribution of your own.

**To index Delta tables**, add Delta's two jars in the same way, from `https://repo1.maven.org/maven2/io/delta/`:

| Spark 4.2 | Spark 3.5 |
|---|---|
| `delta-spark_4.2_2.13/4.4.0/delta-spark_4.2_2.13-4.4.0.jar` | `delta-spark_2.12/3.3.3/delta-spark_2.12-3.3.3.jar` |
| `delta-storage/4.4.0/delta-storage-4.4.0.jar` | `delta-storage/3.3.3/delta-storage-3.3.3.jar` |

## Start Spark with the jars

Give all jars of the folder to Spark, and enable the session extension before the session is created:

```bash
pyspark --jars "$(ls *.jar | paste -sd, -)" \
  --conf spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions \
  --conf spark.indextables.cache.disk.path="$PWD/cache"
```

`spark-shell`, `spark-sql` and `spark-submit` take the same options. If you added Delta's jars, also set its extension and catalog:

```bash
pyspark --jars "$(ls *.jar | paste -sd, -)" \
  --conf spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions,io.delta.sql.DeltaSparkSessionExtension \
  --conf spark.sql.catalog.spark_catalog=org.apache.spark.sql.delta.catalog.DeltaCatalog \
  --conf spark.indextables.cache.disk.path="$PWD/cache"
```

- **The extension** adds the `indexquery` operator and the IndexTables SQL commands. It also keeps searches on the right column in joins.
- **The cache folder** must be on writable local disk. IndexTables discovers a writable `/local_disk0` automatically. If only executors have it, set `spark.indextables.cache.disk.path=/local_disk0` at startup so the driver can plan queries. You can also give the application a local directory of its own as in the example above. Without a usable cache, queries are refused unless you set `spark.indextables.cache.disk.enabled=false`. See [caches](/guides/operations/caches-and-prewarm/).
- **Spark returns every matching row by default.** Add a `LIMIT` for exploration. See [read modes](/guides/query/read-modes/) for the opt-in fast mode.
- IndexTables unpacks its native library into Java's temporary folder. To use another folder, set `spark.indextables.native.extractionDir`.

To use [tables by name](/guides/catalogs/tables-by-name/#set-up) on Spark 4.2 without Delta's or Iceberg's catalog, you need one more setting.

## Check that it works

Write a one-row table and search it:

```python
root = "/data/indextables-check"   # a new directory
df = spark.createDataFrame([(1, "hello index")], ["id", "body"])
(df.write.format("indextables")
   .option("spark.indextables.indexing.typemap.body", "text")
   .mode("append").save(root))
spark.read.format("indextables").load(root).where("body indexquery 'hello'").show()
```

The search returns the row. That proves the jars, the native library, the extension and the disk cache.

If it fails, find the message under [troubleshooting](/guides/operations/troubleshooting/#starting-a-session).

## DataFusion and Polars

Both are built from source. The DataFusion adapter is the Rust crate `indextables-datafusion`; start from the [example program](https://github.com/indextables/indextables/tree/v0.7.0-alpha.1/examples/datafusion) and see [Get started with DataFusion](/start/datafusion/). The Python package for [Polars and Arrow](/guides/polars/read-tables/) is experimental, and it reads tables only: write them with Spark.

## Build from source

You do not need this to use the release. A jar that you build works only on the kind of machine that built it, and on Linux it needs a C library at least as new as the one there.

You need Git, JDK 17, Maven, Rust 1.99.0 or later, Python 3, `protoc`, a C and C++ compiler, Clang, CMake, `pkg-config` and the OpenSSL headers, and 16 GB of memory free of other work. On Ubuntu, this installs everything but Rust:

```bash
sudo apt-get install git openjdk-17-jdk-headless maven python3 \
  build-essential clang cmake pkg-config protobuf-compiler libssl-dev
```

Install Rust with [rustup](https://rustup.rs). Then build in a Git clone, not in an unpacked archive:

```bash
git clone --branch v0.7.0-alpha.1 https://github.com/indextables/indextables
cd indextables
mvn -B -Pspark-3.5 install -Dmaven.test.skip=true    # or -Pspark-4.x for Spark 4.2
```

Maven puts the IndexTables jar and the Arrow C Data jar into the local repository, `~/.m2/repository`. On Linux ARM64, the Spark 3.5 build needs one more file; Maven stops and names it. [Building](https://github.com/indextables/indextables/blob/v0.7.0-alpha.1/docs/building.md) has the details.

## Coming from 0.5.x

The jar, the extension class and several settings changed. Most tables stay as they are, but companions of Iceberg tables must be built again. Read [Migrate from 0.5.x](/guides/migrate/from-0-5/) before you change the jar.
