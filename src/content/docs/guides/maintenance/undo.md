---
title: Undo and recover
description: How to take back a write, a deletion or a setting, how to copy a table and put the copy back, and what cannot be taken back.
sidebar: { order: 4 }
lid:
  reviewed: aa00f0b
  fingerprint: 7cfa06419feb
  class: derived
  cites: [SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-MNT-DROP, SPARK-CAT-DDL, SPARK-OPS-INV, CORE-LOG-SNAP, CORE-LOG-RET, SPARK-WR-MODE]
engine: [spark]
---

A table keeps the files of its older versions for a while. But Spark has no command that returns a table to an older version, and it cannot read one. **If you may want to go back, make a copy before you start.**

## Copy a table

A table is one folder and does not record its own place. So a plain copy of the folder is a complete table.

1. Stop the jobs that write to the table.
2. Copy the whole folder, `_transaction_log` included, with your storage's own tool.

A **companion** is different: it reads its rows from the source's Parquet files. Copy the source too, or build the companion again after you have put the source back.

You can read the copy at its own path, or put it back.

## Put a copy back

1. **Stop every job that reads or writes the table**, and every sync and maintenance command on it. Wait until they have ended. Otherwise readers can mix old and new rows, and a write can be lost.
2. Delete the table's folder and copy the saved folder to its place. Do not mix files of both.
3. Start the jobs again. In an application that kept running, first drop the rows it has cached (`unpersist()`, `UNCACHE TABLE`, or `spark.catalog.clearCache()`). Then run this, and load the table again:

   ```sql
   INVALIDATE INDEXTABLES TRANSACTION LOG CACHE FOR 's3://my-bucket/events';
   ```

A saved copy of `_transaction_log` alone is enough only while every index file that it names still exists. After a `PURGE` it is not.

**If the table is the source of a companion**, run the companion's `BUILD INDEXTABLES COMPANION` command once, right after the restore or the copy, without `FROM VERSION`. Until then a read of [rows that are not synced yet](/guides/companions/unsynced-rows/) can fail, or miss the change for up to an hour.

Never delete or change single files in `_transaction_log` to take a change back. The change can stay in the table without an error.

## What you can take back

| You did | To undo it |
|---|---|
| An append with wrong rows | Overwrite the table with the rows to keep: [read it, filter it, write it](/concepts/concurrency/#read-a-table-and-overwrite-it). For whole partitions use `DROP INDEXTABLES PARTITIONS` or `replaceWhere` |
| An overwrite, or `DROP INDEXTABLES PARTITIONS` | Write the rows again from their source, or put a copy back. Both also take away what others wrote since |
| `CREATE TABLE … LOCATION`, or `DROP TABLE` of such an entry | `DROP TABLE` removes only the name. `CREATE TABLE … LOCATION` with the same path registers the table again |
| An indexing option that you want to change | Overwrite the whole table with the new options. A [token length limit](/guides/tables/field-types/#very-long-words) is the exception: write the rows to a new folder |
| `MERGE SPLITS`, `CHECKPOINT INDEXTABLES` | Nothing to undo: the rows are the same |
| `BUILD INDEXTABLES COMPANION` | Delete the companion's folder. The source is not changed |
| `LINK INDEXTABLES COMPANION` | `UNLINK INDEXTABLES COMPANION FROM <source table>` |
| A dual write | Use the source table's own means, such as Delta's `RESTORE`, then sync the companion |

## What you cannot take back

- **`PURGE INDEXTABLE`** deletes files that the table no longer needs. A copy of the log alone is then no way back, also when the purge [says that it kept the log](/guides/maintenance/purge/#when-a-purge-can-break-an-old-version).
- **`TRUNCATE INDEXTABLES TIME TRAVEL`** deletes the older versions of the log.
- **`DROP INDEXTABLES PARTITIONS`** has no command that takes it back. Only a copy of the folder helps, or the rows from their source.
- **`DROP DATABASE`** deletes the database's folder with everything in it. See [drop a table or a database](/guides/catalogs/tables-by-name/#drop-a-table-or-a-database).

`PURGE` and `TRUNCATE` accept `DRY RUN`. The others do not.
