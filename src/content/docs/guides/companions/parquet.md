---
title: Parquet companions
description: Build and refresh a companion over a directory of Parquet files.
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

- **Files must not be changed in place.** A file that was replaced by one of the same name and size goes unseen, and the companion returns wrong rows. Write a new file under a new name.
- A Variant column must be excluded with `EXCLUDE COLUMNS`. Encrypted Parquet files are refused.
- There are no row-level deletes for a plain Parquet directory; removing rows means removing or replacing files.
