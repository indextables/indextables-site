---
title: Maintenance overview
description: The routine commands that keep a table fast and tidy, what each is for, and when to run it.
sidebar: { order: 1 }
lid:
  reviewed: 0b30cc4
  fingerprint: 5f5e51f090a7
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
| [`TRUNCATE INDEXTABLES TIME TRAVEL`](/guides/maintenance/purge/#truncate-time-travel) | Discard old versions of the log | When history is not needed |
| `DROP INDEXTABLES PARTITIONS` | Remove whole partitions | To expire old data |
| `CHECKPOINT INDEXTABLES` | Write a compact snapshot of the log | Rarely; it happens automatically |
| `REPAIR INDEXFILES TRANSACTION LOG` | Rebuild a log that lists only files that exist | After files were lost |

If an external procedure restores or rolls back the transaction log, stop readers while the log is being restored.

**Do not delete a table and create it again at the same location while a command or a write runs on it.** Nothing in storage locks the location, so work that began on the old table can reach the new one. Stop all writes and maintenance first, or use a [new location](/concepts/concurrency/#delete-a-table-and-create-it-again).

## Naming the table

Every command takes either a quoted location or an unquoted name:

```sql
MERGE SPLITS 's3://my-bucket/events';      -- a location: absolute path or URI
MERGE SPLITS logs.events;                  -- a catalog name
```

A quoted string is always a location and must be absolute. A name is always looked up in the catalog; it is never guessed to be a path.

`WHERE` clauses take predicates on **partition columns only**. A predicate that names no column, such as `WHERE true`, is rejected, so a mistake cannot select the whole table.

## Drop partitions

```sql
DROP INDEXTABLES PARTITIONS FROM logs.events WHERE day < '2026-08-01';
```

`WHERE` is required. A partition is removed when the predicate is true for it, following SQL rules for `NULL`: `region <> 'eu'` does not remove partitions whose `region` is null.

The drop is one commit. The files stay on storage until `PURGE` removes them, which it does only once no retained version of the table lists them; until then, queries that started earlier can still read them.

It returns the number of partitions and index files removed and their total size, or `no_action` when nothing matched.

On a companion, dropping partitions clears the sync watermark, so the next sync reconciles fully. See [keep a companion in sync](/guides/companions/sync/).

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

If index files were deleted from storage outside IndexTables, reads fail on the missing files. `REPAIR` reads the table's latest state, checks which files still exist, and writes a new log at another location that lists only those. It reports how many files were found and how many are missing.

The new log refers to index files under its own root. So before you run the command, copy the index files that still exist to the new root, at the same relative paths. The command fails if one that exists at the source is not at the target, and then writes nothing.

The target's `_transaction_log` must be empty. If the command is interrupted, delete the target's `_transaction_log` and run it again. Afterwards read the table from the new root.

## A routine

For a table with continuous small writes:

1. Enable merge-on-write, or run `MERGE SPLITS` on recent partitions on a schedule.
2. Run `PURGE INDEXTABLE` daily. On an S3-compatible endpoint other than AWS, [tell it about the store's clock](/guides/maintenance/purge/#when-a-purge-deletes-nothing) first; otherwise it deletes nothing.
3. Run `DROP INDEXTABLES PARTITIONS` for data past its lifetime.

The [production checklist](/guides/operations/production-checklist/#schedule) gives the reason for each interval.

## 0.5.x spellings

`TANTIVY4SPARK` is still accepted in place of `INDEXTABLES`, with a deprecation warning. `PURGE INDEXTABLE` is singular, and `REPAIR INDEXFILES` keeps its older keyword.
