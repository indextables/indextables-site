---
title: Dual writes
description: A planned write that adds rows to a Delta or Iceberg source table and indexes the same files in its companion.
sidebar: { order: 8 }
status: planned
lid:
  reviewed: 3a81288
  fingerprint: e59a7dc321ee
  class: derived
  cites: [SPARK-DW]
  docs: [high-level-design.md#Key Design Decisions, spark/dual-write/dual-write-design.md#Context and Design Philosophy, spark/dual-write/dual-write-design.md#Source Commit, spark/dual-write/dual-write-design.md#Companion Step, spark/dual-write/dual-write-design.md#Outcome and Reporting, spark/dual-write/dual-write-design.md#Creating a Table and Its Companion, spark/dual-write/dual-write-design.md#Row-Level Statements, spark/dual-write/dual-write-design.md#Source Committers and Catalogs]
engine: [spark]
---

**Planned, not available yet.**

A dual write is one write that adds rows to a Delta or Iceberg source table as Parquet data files and indexes exactly those files in the table's companion.

Without a dual write, the source table needs its own writer and the companion needs a later sync to catch up. Between them, the companion trails the source.

## Commit order

The source commit goes through the host's Delta or Iceberg library first. The companion step then brings the companion's log to that source version, as a sync would, using the splits built for the files this write produced. The two logs cannot commit as one, so the source commits first; the companion must not show rows the source does not have.

If the companion step fails after the source commit, the rows remain committed and the write succeeds while reporting that the companion is trailing. A later sync can repair the index from the source table's log.

## Planned scope

The planned work starts with Delta, then adds Iceberg. It includes creating a source table and its companion together, as well as row-level statements. For row-level statements, the source engine runs the operation and a catch-up follows.
