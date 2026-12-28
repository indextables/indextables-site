---
title: Parquet companions
description: "Build and refresh a companion index over Parquet files, check its schema, and handle older files written by Spark."
sidebar: { order: 2 }
lid:
  reviewed: aa00f0b
  fingerprint: 8a6751be2f7e
  class: derived
  cites: [SPARK-SYNC-PQ, SPARK-SYNC-CMD, SPARK-SYNC-PART, CORE-SRD-PQ, CORE-SRCH-CMP, SPARK-SYNC-STRM]
engine: [spark]
---

```sql
BUILD INDEXTABLES COMPANION FOR PARQUET 's3://my-bucket/raw/events'
  INDEXING MODES ('message':'text')
  FASTFIELDS MODE HYBRID
  AT LOCATION 's3://my-bucket/indexes/events';
```

The source is a directory of Parquet files. Hive-style subdirectories such as `day=2026-11-01/` become partition columns, in nesting order. **They are text columns**, also when they hold dates or numbers: write `day = '2026-11-01'`, and name partitions instead of comparing them. See [conditions on partitions](/guides/maintenance/overview/#conditions-on-partitions). A folder with an empty value, such as `city=/`, is `NULL`.

## Schema

The schema is read from the Parquet files. To take it from one specific file, name it:

```sql
BUILD INDEXTABLES COMPANION FOR PARQUET 's3://my-bucket/raw/events'
  SCHEMA SOURCE 's3://my-bucket/raw/events/day=2026-11-01/part-0000.parquet'
  AT LOCATION 's3://my-bucket/indexes/events';
```

When a Parquet file lacks a nullable member of a requested struct, the reader supplies null for that member. A missing non-nullable member fails the scan and the error identifies the file and member.

### Columns with `CHAR`, `VARCHAR` or a collation

Parquet itself knows only strings. Spark notes in the file that a column is `CHAR(n)`, `VARCHAR(n)` or has a collation. The companion keeps that type, so a filter finds the rows that `spark.read.parquet` of the folder finds: `c = 'ab'` on a `CHAR(5)` column finds the padded value. An aggregate that depends on the padding or the collation, such as `GROUP BY` on a `CHAR` column, is left to Spark, and [refused by default](/guides/query/aggregates/).

- **Files that disagree.** The first file by path that has the column decides, as in Spark. If that file is deleted, the type can change, and a sync does not always notice. Keep one type for a column in all files of a folder.
- **Files that do not state the type.** The column is then a plain string. Spark 4.2 writes such files with `INSERT` into a table with a `CHAR` column. Name a file that has the type with `SCHEMA SOURCE` when you build the companion.

### Every column can be `NULL`

As with `spark.read.parquet`, every column of such a companion admits `NULL`, also one that all files declare as required. If you know that `id` has no `NULL`, count with `count(*)`: it only counts rows, where `count(id)` has to look into the index.

### After an update from an older version

**Sync the companion once.** Until then the types it recorded earlier count: where it says `STRING` for a `CHAR` column, `c = 'ab'` finds no padded value, and where it says that a column is required, `c IS NULL` finds nothing. The sync corrects this without indexing the rows again.

One case it does not correct: the first file by path lacks the column. Compare a filter on the companion with the same filter on the folder:

```python
folder = spark.read.option("mergeSchema", "true").parquet("s3://my-bucket/raw/events")
folder.where("c = 'ab'").count()
```

If the numbers differ, build a new companion at a new location.

## Refreshing

A Parquet directory has no version history, so every run compares the directory with the companion: new files are indexed, and index files whose source files are gone are removed. Run the same command again to refresh, or keep it running:

```sql
BUILD INDEXTABLES COMPANION FOR PARQUET 's3://my-bucket/raw/events'
  AT LOCATION 's3://my-bucket/indexes/events'
  WITH STREAMING POLL INTERVAL 5 MINUTES;
```

Keep visible non-Parquet files such as `README` out of the source directory and its subdirectories. A sync stops and names such a file. If the directory has no data files, the sync also stops and the companion keeps its previous rows. Check the source path before retrying.

## Old files written by Spark

Spark 2, and later versions in legacy mode, wrote old dates and times in another calendar. A companion recognizes such files by the marks that Spark left in them.

- **Dates before 1582-10-15** are converted when they are read. The index holds dates from 1677-09-22; leave a column with earlier dates out of it with `EXCLUDE COLUMNS`.
- **Times before 1900** make the read or the build fail, naming the file and the column. Read the files with Spark, write them to a new location with `spark.sql.parquet.datetimeRebaseModeInWrite` and `spark.sql.parquet.int96RebaseModeInWrite` set to `CORRECTED`, and build the companion over the new files.

## Limits

- **Files must not be changed in place.** A file that was replaced by one of the same name and size makes the companion return wrong rows. The next sync usually takes in the changed file, but do not rely on it: write a new file under a new name. If it happened, build a new companion at a new location.
- A Variant column must be excluded with `EXCLUDE COLUMNS`. Encrypted Parquet files are refused.
- There are no row-level deletes for a plain Parquet directory; removing rows means removing or replacing files.
