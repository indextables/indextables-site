---
title: Dual writes
description: One write that adds rows to a Delta or Iceberg source table and indexes the same files in its companion. Delta appends are being built; the rest is planned.
sidebar: { order: 8 }
status: changing
lid:
  reviewed: 59220b4
  fingerprint: 218de3767db4
  class: derived
  cites: [SPARK-DW]
  docs: [high-level-design.md#Key Design Decisions, spark/dual-write/dual-write-design.md#Context and Design Philosophy, spark/dual-write/dual-write-design.md#Entry Points and Enabling, spark/dual-write/dual-write-design.md#User Documentation]
engine: [spark]
---

:::caution[Still being built]
Dual writes are off unless you enable them, and only **appends to an existing Delta table** are being delivered so far. Iceberg tables, statements that create a table with its companion, and row-level statements are refused. The statement forms and settings can still change; the settings are listed under `dualWrite.*` in the [configuration reference](/reference/configuration/).
:::

A dual write is one write, asked for explicitly, that adds rows to a Delta or Iceberg source table as Parquet data files and indexes exactly those files in the table's companion. The result is an ordinary Delta or Iceberg table, readable by any engine, and a companion that is current as of the write.

Without a dual write, the source table needs its own writer and the companion needs a later sync to catch up. Between them, the companion trails the source.

## What a dual write targets

The target is always a companion, and the source table is always the one that companion indexes. With dual writes enabled, a write reaches a companion in one of two ways:

- **By the source table's name under an IndexTables catalog.** The catalog loads the source table and follows its [companion link](/guides/catalogs/companion-links/).
- **By the companion's own root or session-catalog entry.** The source is the one the companion records.

With dual writes not enabled, a write to a companion is refused, as before, and nothing else about reads, writes or syncs changes.

The companion must exist first. Create it with `BUILD INDEXTABLES COMPANION … AT LOCATION` before the first dual write. A write by path to a root that holds no IndexTables table creates a standalone table there, whatever a source table's link says.

The DataFrame must match the source table's schema. Change the schema with the source table's own `ALTER TABLE`; the next sync applies it to the companion. Replacing the source table's definition is refused, because a replaced table needs a new companion.

## Commit order

The two logs cannot commit as one, so the order is fixed.

1. **The source table commits first.** IndexTables writes the commit to the table's own log itself. A companion ahead of its source would return rows the table does not have.
2. **The companion step follows.** It brings the companion's log to that source version, as a sync would, using the splits built for the files this write produced.

If the companion step fails after the source commit, the rows are in the source table, durably, and the statement says so. The companion trails, the state it is in between any two syncs, and the next dual write or a sync brings it up to date. A failure never loses or doubles a row.

## Delta: appends only

A dual write to a Delta table is an append. An overwrite, or a write whose input reads the table it writes, is refused: make those changes with the table's own engine and then sync the companion.

A Delta commit is published by creating the version file atomically. That excludes every other writer that creates versions the same way. A table whose other writers coordinate through a log store that does not, such as one coordinated through DynamoDB, is refused, and the configuration reference lists the opt-in for a single-driver log store. The rule rests on every Delta writer of the table being configured as your session declares.

A dual write checkpoints the Delta table at the table's own checkpoint interval and removes no log file. Tables whose Delta protocol or features the commit cannot write are refused; write those with their own engine and sync.

## Planned

- Iceberg source tables.
- Creating a source table and its companion in one statement.
- Row-level statements, where the source engine runs the operation and a catch-up follows.
- Delta overwrites.
