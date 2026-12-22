---
title: Install
description: Artifacts, supported Spark versions, platforms and how to build from source.
sidebar: { order: 3 }
lid:
  reviewed: 03d51a0
  fingerprint: 36b869d8c1ab
  class: derived
  cites: [SPARK-NB-PKG, SPARK-NB-LOAD, DF-AD-DEP, SPARK-OPS-GRAM, SPARK-RD-IQ, CORE-TF-PROT, SPARK-CFG-CORE-610, SPARK-CFG-SRC-016]
engine: [spark, datafusion]
---

IndexTables is at version `0.1.0-SNAPSHOT`. Artifacts are built from source until the first release is published.

## Spark

| Spark | Scala | Artifact (`io.indextables`) | Maven profile |
|---|---|---|---|
| 3.5.9 | 2.12 | `indextables-spark-3.5_2.12` | `spark-3.5` |
| 4.2.0 | 2.13 | `indextables-spark-4.2_2.13` | `spark-4.x` |

These are the versions the build is pinned to and tested with. They are not a promise of compatibility with every Spark 4 release.

The jar bundles a native library built for the machine that built it. Native builds cover Linux and macOS on `x86_64` and `aarch64`. Build on the same operating system and architecture as your cluster. On Linux, build on a system whose C library is no newer than the cluster's.

## Build from source

You need:

- Git. Build in a Git clone, not in an unpacked archive: the build uses Git to identify the native sources.
- JDK 17 and Maven.
- Rust 1.99.0 or later.
- Python 3.
- `protoc`, a C and C++ compiler, Clang, CMake, `pkg-config` and the OpenSSL headers.

On Ubuntu, this installs everything but Rust:

```bash
sudo apt-get install git openjdk-17-jdk-headless maven python3 \
  build-essential clang cmake pkg-config protobuf-compiler libssl-dev
```

Install Rust with [rustup](https://rustup.rs). Then build the native library once, in release mode, and package the jar for your Spark version:

```bash
git clone https://github.com/indextables/indextables
cd indextables
(cd native && cargo build --release --locked -p indextables-jni)

# Spark 3.5
mvn -B -Pspark-3.5 clean install -Dmaven.test.skip=true -Dskip.cargo=true

# or Spark 4.2
mvn -B -Pspark-4.x clean install -Dmaven.test.skip=true -Dskip.cargo=true
```

`-Dskip.cargo=true` makes Maven use the library you just built. Without it, Maven compiles the native code itself, including a second copy for tests. The optimized native build takes a while and needs several gigabytes of memory. `CARGO_BUILD_JOBS` limits how many compilers run at once.

`install` puts two files you need in the local Maven repository, `~/.m2/repository`:

| File | Spark 3.5 | Spark 4.2 |
|---|---|---|
| The IndexTables jar, under `io/indextables/` | `indextables-spark-3.5_2.12-0.1.0-SNAPSHOT.jar` | `indextables-spark-4.2_2.13-0.1.0-SNAPSHOT.jar` |
| Arrow C Data, under `org/apache/arrow/arrow-c-data/` | `arrow-c-data-12.0.1.jar` | `arrow-c-data-19.0.0.jar` |

Spark supplies every other dependency.

On Linux ARM64, the Spark 3.5 build needs one more file, because Arrow C Data 12.0.1 has no native library for that platform. Without it Maven stops and names the missing file, `libarrow_cdata_jni.so`, and where to put it. The repository's `scripts/release-native.sh linux-aarch64` builds the file and the ARM64 IndexTables library. The script needs Docker and an x86-64 machine. Spark 4.2 does not need this step.

## Start Spark with the jars

Put both jars on the driver and executor classpaths, and enable the session extension before the session is created. From a shell:

```bash
repo="$HOME/.m2/repository"

# Spark 3.5
jars="$repo/io/indextables/indextables-spark-3.5_2.12/0.1.0-SNAPSHOT/indextables-spark-3.5_2.12-0.1.0-SNAPSHOT.jar"
jars="$jars,$repo/org/apache/arrow/arrow-c-data/12.0.1/arrow-c-data-12.0.1.jar"

# or Spark 4.2
jars="$repo/io/indextables/indextables-spark-4.2_2.13/0.1.0-SNAPSHOT/indextables-spark-4.2_2.13-0.1.0-SNAPSHOT.jar"
jars="$jars,$repo/org/apache/arrow/arrow-c-data/19.0.0/arrow-c-data-19.0.0.jar"

pyspark --jars "$jars" \
  --conf spark.sql.extensions=io.indextables.extensions.IndexTablesSparkExtensions \
  --conf spark.indextables.cache.disk.path=/data/indextables-cache
```

`spark-shell`, `spark-sql` and `spark-submit` take the same options. On a cluster, use a path that every executor can write for the [disk cache](/guides/operations/caches-and-prewarm/), or set `spark.indextables.cache.disk.enabled=false` to run without one.

The extension adds the `indexquery` operator and the IndexTables SQL commands. To use [tables by name](/guides/catalogs/tables-by-name/#set-up) on Spark 4.2, you may also need a session-catalog setting.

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

If it fails:

| Error | Cause and remedy |
|---|---|
| `Syntax error at or near` the search text, or `INDEXTABLES` reported as a table that cannot be found | The session extension is not enabled. Set `spark.sql.extensions` before the session is created |
| `the L2 disk cache is not configured` | Set `spark.indextables.cache.disk.path`, or set `spark.indextables.cache.disk.enabled=false`. Set it before the application starts |
| `spark.indextables.cache.disk.path is … but … is in effect in this JVM` | The cache path cannot change while Spark runs. Restart the application |
| `NoClassDefFoundError: org/apache/arrow/c/ArrowArray` | The Arrow C Data jar is missing from the classpath |
| `the memory reservation of category … was denied` | Spark has too little memory for the operation; `MERGE SPLITS` in a small local session is a common case. Raise `spark.driver.memory` in local mode, or `spark.executor.memory` on a cluster |
| `requires identifier-bearing session-catalog resolution` | On Spark 4.2, tables by name need [the session-catalog setting](/guides/catalogs/tables-by-name/#set-up) |

## DataFusion

The adapter is the Rust crate `indextables-datafusion`, in `native/datafusion` of the product repository. It is built against a pinned DataFusion version; use the version the workspace pins. See [Get started with DataFusion](/start/datafusion/).

## Coming from 0.5.x

The Maven coordinates, the extension class and several settings changed. Tables written by 0.5.5 remain readable. See [Migrate from 0.5.x](/guides/migrate/from-0-5/).
