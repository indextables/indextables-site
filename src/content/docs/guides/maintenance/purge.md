---
title: Purge files and truncate history
description: PURGE INDEXTABLE deletes unreferenced files after a retention period. TRUNCATE TIME TRAVEL discards old versions.
sidebar: { order: 3 }
lid:
  reviewed: aa00f0b
  fingerprint: 6fb90b80b32c
  class: derived
  cites: [SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-WR-POW, CORE-LOG-RET, CORE-MAINT-PRG, SPARK-CFG-CORE, SPARK-STR-EXP, CORE-STO-CFG]
  docs: [high-level-design.md#Wire compatibility at the latest format, spark/maintenance/maintenance-design.md#PURGE INDEXTABLE, spark/maintenance/maintenance-design.md#TRUNCATE TIME TRAVEL]
engine: [spark]
---

Overwrites, merges and partition drops remove files from the table without deleting them from storage. Failed writes can leave files that were never part of the table. `PURGE` deletes both kinds, once they are old enough. **What a purge deleted cannot be brought back.** If you may want an old version, [copy the table first](/guides/maintenance/undo/).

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
| `OLDER THAN` | Delete only files that are older. 7 days if you leave it out |
| `TRANSACTION LOG RETENTION` | How long old versions of the log are kept. The setting `logRetention.duration`, 30 days, if you leave it out |
| `DRY RUN` | Delete nothing and report what would go. It counts data files and manifests, not the old versions of the log that a real purge also deletes |

### When a file can be deleted

A purge deletes an index file only when all of these hold:

1. **No version of the last 30 days names it**, or of the time you set with `logRetention.duration` or `TRANSACTION LOG RETENTION`.
2. **It is older than the retention of the command**, 7 days or `OLDER THAN`.
3. **It is older than 12 hours**, or than the time the table has recorded as `purge.orphanFloor`. This protects files of writes that still run. No option lowers it. A shorter `OLDER THAN` is refused; with `purge.retentionCheckEnabled=false` the command runs and still keeps these files.
4. **No write is in progress.** A purge waits for the writes of its own Spark application. A write of another application leaves a marker, and no index file is deleted while the marker holds. Old versions of the log are deleted all the same.
5. **The store's clock is known.** See [when a purge deletes nothing](#when-a-purge-deletes-nothing).

So a merge or an overwrite frees its old files after about 30 days. Only IndexTables' own files are candidates. Other files in the folder, and other tables below it, are left alone.

A writer that may not delete its marker holds the index files back for about 13 hours after each write. A table that is written more often then never gets rid of any. Give writers [that permission](/guides/storage/security/#permissions-on-storage).

### When a purge can break an old version

A purge normally deletes old versions of the log together with the files that only they need. **In one case it deletes the files and keeps the versions:** when it cannot confirm that the newest checkpoint of the table is right. Some checkpoints written by 0.5.5 cause this.

- **The table as it is now stays complete.**
- A stream or a long query that still needs one of these old versions fails.
- A saved copy of `_transaction_log` alone is no longer a way back.

The `status` can be `success` all the same. Read `metrics.message`: it then says `failed verification, so the log was kept`. After the next commit, run `CHECKPOINT INDEXTABLES` and purge again.

File retention and log retention are separate. Reading an old version needs both its log and its files. Only the [DataFusion adapter](/guides/datafusion/adapter/#a-provider-reads-one-version) and the [Python package](/guides/polars/read-tables/) can open an old version; Spark reads the current one.

### When a purge deletes nothing

`PURGE` compares file ages using the storage service's own clock. It has a built-in bound for that clock on the standard AWS S3 endpoints. Local file systems offer no such clock, and for any other S3 endpoint the clock's accuracy is unknown. In both cases the command succeeds and deletes no index file, `DRY RUN` included, and its message says:

```text
cleanup skipped because storage time could not be established …
```

For another S3 endpoint, such as a MinIO server, you can state a bound. The value is the endpoint, one space, and a number of milliseconds. Write the endpoint in lower case with its scheme, without a trailing slash or a default port:

```python
spark.conf.set("spark.indextables.storage.purge.clockAssertion",
               "https://minio.example.com:9000 300000")
```

Setting it in a running session is fine: it is not a secret. The number is the most by which the clock that dates the service's responses can run ahead of the clock that dates its objects. Choose it with care: if it is too small, a purge can delete a file that is newer than the retention period. A value that names a different endpoint is not used, and the purge still deletes nothing. Local file systems have no equivalent.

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
| `success` | The purge finished. It can still have deleted nothing, or have kept the log: read the counts and `message` |
| `partial` | Eligible files remain, because `purge.maxFilesToDelete` was reached or a reader may still hold them. Run the command again |
| `dry_run` | Nothing was deleted |

**Read `metrics.message` as well as `metrics.status`.** An automated job should look for these texts:

| The message says | Meaning | Do this |
|---|---|---|
| `No orphaned files found` | Every file is still named by the table or by a kept old version | Nothing |
| `… all are newer than retention period` | The files are too young | Wait |
| `… a write that may still be running keeps them … until <time>` | A write runs, or one ended without deleting its marker | Purge again after that time (UTC). If each purge says so with no write running, check the permission of the writers |
| `… failed verification, so the log was kept` | The newest checkpoint could not be confirmed. Files that only old versions name can be gone | See [above](#when-a-purge-can-break-an-old-version) |
| `… are kept until <time>, because a running session may still read them` | Log files replaced less than an hour ago | Run the command again after that time (UTC) |
| `cleanup skipped …` | The store's clock is not known | See [above](#when-a-purge-deletes-nothing) |

```python
row = spark.sql("PURGE INDEXTABLE logs.events").first()
print(row["metrics"]["status"], row["metrics"]["message"])
```

If the command does not return, Spark's log says every minute that it waits for a write of the same application. When such writes overlap without a gap, the purge never starts: pause them.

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

This discards the old versions of the log, writing a checkpoint of the newest version first if needed. The rows of the table stay the same. **The old versions cannot be brought back.** A streaming query that still needs one of them fails, and must be started again with a new checkpoint.

- **The last hour stays.** A log file is kept for one hour after a newer one replaced it, because a running session may still read it. The `message` names the time from which you can run the command again. No setting shortens the hour.
- **The newest version stays, too.** It still names the files that it replaced. So the files of a merge are freed only after a further commit, such as the next append.
- **No index file is deleted.** Run `PURGE` afterwards.

To free space before the 30 days have passed, and give up the old versions:

```sql
MERGE SPLITS logs.events;
-- after the next append, and an hour later:
TRUNCATE INDEXTABLES TIME TRAVEL logs.events;
-- when the replaced files are 12 hours old:
PURGE INDEXTABLE logs.events OLDER THAN 12 HOURS;
```

It returns the checkpoint version, the number of versions and checkpoints deleted, and the number of live index files kept.

Do not run the command while a write runs that takes more than an hour. The write can then fail at its end, and must be run again.
