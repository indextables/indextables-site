---
title: Purge files and truncate history
description: PURGE INDEXTABLE deletes unreferenced files after a retention period. TRUNCATE TIME TRAVEL discards old versions.
sidebar: { order: 3 }
lid:
  reviewed: 0b30cc4
  fingerprint: d55ae4064aa6
  class: derived
  cites: [SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-WR-POW, CORE-LOG-RET, CORE-MAINT-PRG, SPARK-CFG-CORE, SPARK-STR-EXP, CORE-STO-CFG]
  docs: [high-level-design.md#Wire compatibility at the latest format, spark/maintenance/maintenance-design.md#PURGE INDEXTABLE, spark/maintenance/maintenance-design.md#TRUNCATE TIME TRAVEL]
engine: [spark]
---

Overwrites, merges and partition drops remove files from the table without deleting them from storage. Failed writes can leave files that were never part of the table. `PURGE` deletes both kinds, once they are old enough.

## Purge

```sql
PURGE INDEXTABLE logs.events DRY RUN;      -- see what would be deleted

PURGE INDEXTABLE logs.events;

PURGE INDEXTABLE logs.events
  OLDER THAN 14 DAYS
  TRANSACTION LOG RETENTION 60 DAYS;
```

```text
PURGE INDEXTABLE <table>
  [OLDER THAN <n> (DAYS | HOURS)]
  [TRANSACTION LOG RETENTION <n> (DAYS | HOURS)]
  [DRY RUN]
```

Note the singular `INDEXTABLE`.

| Clause | Meaning |
|---|---|
| `OLDER THAN` | Delete unreferenced index files last modified longer ago than this |
| `TRANSACTION LOG RETENTION` | Delete log versions older than this that a checkpoint has made unnecessary |
| `DRY RUN` | Report counts, sizes and sample paths; delete nothing |

### What is safe

- **Only unreferenced files are deleted.** A file any retained version of the table still lists is kept. So files replaced by a merge or an overwrite are deleted only after the log versions that mention them have expired, or have been discarded by [`TRUNCATE TIME TRAVEL`](#truncate-time-travel).
- **Recent orphans are kept.** The floor protects files of writes still in progress. An `OLDER THAN` shorter than the table's `purge.orphanFloor` is rejected, and so is a log retention shorter than 24 hours, unless `purge.retentionCheckEnabled` is `false`. Even then no orphaned split younger than the floor is deleted, but a short log retention takes effect. The floor is read from the table's own properties; setting it in the session changes nothing, and there is no command yet that sets it on a table.
- **Only IndexTables' own files are candidates.** Other files under the location are left alone, as are other tables nested below it.
- **Files that a query may still hold are kept.** Within one Spark application, a purge checks, right before it deletes a file, whether an executor may still hold it. It keeps such files, says so in `message`, and the next purge looks at them again.
- **The table stays reconstructible.** Log versions are deleted only where a checkpoint covers them.

File retention and log retention are separate. Reading an old version requires both its log history and the files it references. Only the [DataFusion adapter](/guides/datafusion/adapter/#a-provider-reads-one-version) can open an old version; Spark reads the current one. A 0.5.5 reader can keep using a cached snapshot after history expires. See [migration precautions](/guides/migrate/from-0-5/#maintenance-during-a-rolling-upgrade).

### When a purge deletes nothing

`PURGE` compares file ages using the storage service's own clock. It has a built-in bound for that clock on the standard AWS S3 endpoints. Local file systems offer no such clock, and for any other S3 endpoint the clock's accuracy is unknown. In both cases the command succeeds and deletes nothing, `DRY RUN` included, and its message reads:

```text
cleanup skipped because storage time could not be established
```

For another S3 endpoint, such as a MinIO server, you can state a bound. The value is the endpoint, one space, and a number of milliseconds. Write the endpoint in lower case with its scheme, without a trailing slash or a default port:

```python
spark.conf.set("spark.indextables.storage.purge.clockAssertion",
               "https://minio.example.com:9000 300000")
```

The number is the most by which the clock that dates the service's responses can run ahead of the clock that dates its objects. Choose it with care: if it is too small, a purge can delete a file that is newer than the retention period. A value that names a different endpoint is not used, and the purge still deletes nothing. Local file systems have no equivalent.

### What a purge returns

One row: `table_path` and `metrics`. The results are fields of `metrics`:

| Field | Meaning |
|---|---|
| `status` | See below |
| `orphaned_files_found` | Unreferenced files found, including those too recent to delete |
| `orphaned_files_deleted`, `size_mb_deleted` | What was deleted. Under `DRY RUN` the count is 0 and the size is what would be deleted |
| `retention_hours` | The file retention that was applied |
| `tx_log_files_deleted` | Log version files deleted |
| `expired_states_found`, `expired_states_deleted` | Old log checkpoints past the retention |
| `dry_run`, `duration_ms` | Whether this was a dry run, and how long it took |
| `message` | What was found, kept or skipped, and why |

| `metrics.status` | Meaning |
|---|---|
| `success` | The purge finished. It can still have deleted nothing: check the counts and `message` |
| `partial` | Eligible files remain, because `purge.maxFilesToDelete` was reached or a reader may still hold them. Run the command again |
| `dry_run` | Nothing was deleted |

A held purge, described above, also reports `success` or `dry_run`. Only its `message` tells you that it was held, so an automated job should check for it.

### Purge automatically after writes

```python
spark.conf.set("spark.indextables.purgeOnWrite.enabled", "true")
```

When such a purge is skipped because storage time could not be established, the driver logs a warning with the table's location and the reason. The write itself is unaffected. Settings are under `purgeOnWrite.*` in the [configuration reference](/reference/configuration/).

## Truncate time travel

```sql
TRUNCATE INDEXTABLES TIME TRAVEL logs.events DRY RUN;
TRUNCATE INDEXTABLES TIME TRAVEL logs.events;
```

Discards every version of the log below a checkpoint of the latest version, writing that checkpoint first if needed. Afterwards the table has its current contents and no history. That is the command's purpose. It cannot be undone. A streaming query that still needs a discarded version fails rather than skipping it, and must be restarted from a new checkpoint.

Unlike `PURGE`, it applies no retention period. It does not delete index files; run `PURGE` afterwards to remove the files that only the discarded versions referenced.

It returns the checkpoint version, the number of versions and checkpoints deleted, and the number of live index files kept.

A writer whose planning version has been discarded can fail its conflict check. Replan against the current table before retrying.
