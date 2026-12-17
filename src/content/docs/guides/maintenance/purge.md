---
title: Purge files and truncate history
description: PURGE INDEXTABLE deletes unreferenced files after a retention period. TRUNCATE TIME TRAVEL discards old versions.
sidebar: { order: 3 }
lid:
  reviewed: 44c04db
  fingerprint: 1cc6d0d71dca
  class: derived
  cites: [SPARK-MNT-PRG, SPARK-MNT-TT, SPARK-WR-POW, CORE-LOG-RET, CORE-MAINT-PRG, SPARK-CFG-CORE]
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

- **Only unreferenced files are deleted.** A file any retained version of the table still lists is kept.
- **Recent orphans are kept.** A split retention shorter than the table’s `purge.orphanFloor` is rejected while the retention check is enabled. Disabling the check does not bypass the floor for orphaned splits or extend log retention.
- **Only IndexTables' own files are candidates.** Other files under the location are left alone, as are other tables nested below it.
- **The table stays reconstructible.** Log versions are deleted only where a checkpoint covers them.

File retention and log retention are separate. Reading an old version requires both its log history and the files it references. A 0.5.5 reader can keep using a cached snapshot after history expires. See [migration precautions](/guides/migrate/from-0-5/#maintenance-during-a-rolling-upgrade).

### Purge automatically after writes

```python
spark.conf.set("spark.indextables.purgeOnWrite.enabled", "true")
```

Settings are under `purgeOnWrite.*` in the [configuration reference](/reference/configuration/).

## Truncate time travel

```sql
TRUNCATE INDEXTABLES TIME TRAVEL logs.events DRY RUN;
TRUNCATE INDEXTABLES TIME TRAVEL logs.events;
```

Discards every version of the log below a checkpoint of the latest version, writing that checkpoint first if needed. Afterwards the table has its current contents and no history: time travel to earlier versions stops working. That is the command's purpose.

Unlike `PURGE`, it applies no retention period. It does not delete index files; run `PURGE` afterwards to remove the files that only the discarded versions referenced.

It returns the checkpoint version, the number of versions and checkpoints deleted, and the number of live index files kept.

A writer whose planning version has been discarded can fail its conflict check. Replan against the current table before retrying.

If an external procedure restores or rolls back the transaction log, stop readers while the log is being restored.
