---
title: Maintenance overview
description: The routine commands that keep a table tidy, what each is for, when to run it, and what each takes away.
sidebar: { order: 1 }
lid:
  reviewed: aa00f0b
  fingerprint: 71a2103f0a41
  class: derived
  cites: [SPARK-MNT-GEN, SPARK-MNT-MRG, SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-MNT-DROP, SPARK-MNT-CKPT, SPARK-MNT-REP, CORE-LOG-CKPT-034, CORE-MAINT-CKPT, SPARK-OPS-LEG, CORE-MAINT-REP]
  docs: [spark/maintenance/maintenance-design.md#DROP PARTITIONS, spark/maintenance/maintenance-design.md#CHECKPOINT / COMPACT, spark/maintenance/maintenance-design.md#REPAIR INDEXFILES TRANSACTION LOG]
engine: [spark]
---

Tables are made of immutable files, so writing and deleting leave things behind: many small index files, files no longer referenced, and a growing log. Maintenance commands deal with each. They run as Spark SQL with the session extension enabled.

| Command | Purpose | Run it |
|---|---|---|
| [`MERGE SPLITS`](/guides/maintenance/merge-splits/) | Combine small index files into larger ones | After loads, or daily |
| [`PURGE INDEXTABLE`](/guides/maintenance/purge/) | Delete files no longer referenced, past a retention period | Daily |
| [`TRUNCATE INDEXTABLES TIME TRAVEL`](/guides/maintenance/purge/#truncate-time-travel) | Discard old versions of the log, but for the last hour | When history is not needed |
| [`DROP INDEXTABLES PARTITIONS`](#drop-partitions) | Remove whole partitions. No undo, no `DRY RUN` | To expire old data |
| `CHECKPOINT INDEXTABLES` | Write a compact snapshot of the log | Rarely; it happens automatically |
| [`REPAIR INDEXFILES TRANSACTION LOG`](#repair) | Write a new log for a copy of the table | When the log gives trouble |

Three of these take something away for good: `PURGE`, `TRUNCATE` and `DROP INDEXTABLES PARTITIONS`. Read [undo and recover](/guides/maintenance/undo/) before you need it.

**Do not delete a table and create it again at the same location while a command or a write runs on it.** A write can report success and lose its rows, and a command can delete files of the new table. [Overwrite the table](/concepts/concurrency/#delete-a-table-and-create-it-again) instead.

## Naming the table

Every command takes either a quoted location or an unquoted name:

```sql
MERGE SPLITS 's3://my-bucket/events';      -- a location: absolute path or URI
MERGE SPLITS logs.events;                  -- a catalog name
```

A quoted string is always a location and must be absolute. A name is always looked up in the catalog; it is never guessed to be a path.

`WHERE` clauses take conditions on **partition columns only**. A condition that names no column, such as `WHERE true`, is refused, so a mistake cannot select the whole table.

## Conditions on partitions

`MERGE SPLITS`, `DROP INDEXTABLES PARTITIONS` and `BUILD INDEXTABLES COMPANION` take `=`, `<>`, `<`, `<=`, `>`, `>=`, `IN`, `BETWEEN`, `IS NULL` and `IS NOT NULL`, joined with `AND`, `OR` and `NOT`. Everything else is refused before anything changes, and the error says what to write.

**Write a value of the column's own type, spelled as it is stored:** `day = DATE '2026-11-01'` on a date, `year = 2026` on a number, `month IN ('01', '02')` on a text column. In a companion of a Parquet directory every partition column is a text column.

| You write | What happens | Write instead |
|---|---|---|
| `month < '5'` on a text column | It compares text, so `'10'`, `'11'` and `'12'` are **selected too** | The partitions by name: `month IN ('1', '2', '3', '4')` |
| `month < 5` or `month <> 1` on a text column | Refused | The partitions by name |
| `month = 1` on a text column | Takes the partition `1` and not `01`. A `SELECT` with the same condition finds both | `month IN ('1', '01')` |
| `day = current_date()`, a cast or arithmetic | Refused | The value itself |
| `f = 0.1` on a `FLOAT` column | Refused | `f = 0.1F` |

To see what a condition selects, look first: `SELECT DISTINCT month FROM logs.events WHERE …`.

## Drop partitions

```sql
SELECT day, count(*) FROM logs.events WHERE day < DATE '2026-08-01' GROUP BY day;   -- look first
DROP INDEXTABLES PARTITIONS FROM logs.events WHERE day < DATE '2026-08-01';
```

**There is no undo and no `DRY RUN`.** `WHERE` is required. A partition is removed when the predicate is true for it, following SQL rules for `NULL`: `region <> 'eu'` does not remove partitions whose `region` is null.

The drop is one commit. The files stay on storage until a [purge](/guides/maintenance/purge/#when-a-file-can-be-deleted) removes them; until then, queries that started earlier can still read them.

It returns the number of partitions and index files removed and their total size, or `no_action` when nothing matched.

**On a companion, the next sync brings the partitions back**, because the source still has the rows. Delete them in the source, or build the companion with a `WHERE`. See [keep a companion in sync](/guides/companions/sync/).

## Checkpoint

```sql
CHECKPOINT INDEXTABLES logs.events;
```

A checkpoint saves a compact table state so readers can replay only later versions. The final compaction step can include commits that arrived during the operation. Checkpoints are written automatically as the log grows; run this by hand before a burst of readers, or after a large import. `COMPACT INDEXTABLES` is a synonym. It is unrelated to `MERGE SPLITS`, which compacts index files.

## Repair

```sql
REPAIR INDEXFILES TRANSACTION LOG 's3://my-bucket/events/_transaction_log'
  AT LOCATION 's3://my-bucket/events-repaired/_transaction_log';
```

`REPAIR` is for a table whose log still reads but gives trouble, such as a checkpoint that cannot be confirmed, or a log that names files that are gone. It writes one new log from the newest version of the old one, and does not change the old table. **It cannot bring rows back:** an index file that is gone is left out, and its rows with it.

1. Stop every job that writes to the table, and every stream that reads it.
2. Copy the table's folder, without `_transaction_log`, to a new place. The command fails if a file that exists at the source is missing at the target, or if the target already has a log.
3. Run the command.
4. Read the row it returns. **If `missing_splits` is not 0, rows are missing**, although `status` says `success`. Write the table again from its source instead.
5. Compare the number of rows with the old table, and let your jobs use the new one. Start streams with a new checkpoint **and a new, empty target**: they deliver all rows again.

If the command is interrupted, delete the target's `_transaction_log` and run it again.

## A routine

For a table with continuous small writes:

1. Enable merge-on-write, or run `MERGE SPLITS` on recent partitions on a schedule.
2. Run `PURGE INDEXTABLE` daily. On an S3-compatible endpoint other than AWS, [tell it about the store's clock](/guides/maintenance/purge/#when-a-purge-deletes-nothing) first; otherwise it deletes nothing.
3. Run `DROP INDEXTABLES PARTITIONS` for data past its lifetime.

The [production checklist](/guides/operations/production-checklist/#schedule) gives the reason for each interval.

## 0.5.x spellings

`TANTIVY4SPARK` is still accepted in place of `INDEXTABLES`, with a deprecation warning. `PURGE INDEXTABLE` is singular, and `REPAIR INDEXFILES` keeps its older keyword.
