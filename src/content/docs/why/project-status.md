---
title: Project status
description: What Alpha means for IndexTables, what may change, what you can rely on, where to report a problem, and how versions and security fixes work.
sidebar: { order: 3 }
lid:
  reviewed: 0b30cc4
  fingerprint: f9e617f010e9
  class: derived
  cites: [SPARK-NB-PKG, CORE-TF-PROT, CORE-TF-CMT, CORE-LOG-SNAP, SPARK-RD-ACC, SPARK-RD-AGG, CORE-TAIL, CORE-QRY-PAT]
  docs: [high-level-design.md#Wire compatibility at the latest format]
engine: [spark, datafusion]
---

IndexTables is on its way to a public Alpha. The version today is `0.1.0-SNAPSHOT`. No package is published: you [build it from source](/start/install/).

## What Alpha means here

Features marked *Available* on the [availability page](/reference/availability/) work, within the limits shown. Others are unfinished. There are [known defects](/guides/operations/troubleshooting/#known-defects), which stay listed until each is fixed. Try IndexTables on a copy, or as a [companion](/guides/companions/overview/) to a table you keep.

## What is still being built

The [availability page](/reference/availability/) lists every feature that is partial or planned. Two matter most for the Alpha:

- **Rows that are not synced yet.** A query on a companion of a Delta table will be able to [include rows the companion has not indexed](/guides/companions/unsynced-rows/). The Alpha waits for this.
- **General patterns.** Finding rows for any `LIKE` pattern or regular expression through the index is not part of the Alpha. The engine evaluates such filters itself.

[Changes prepared for the Alpha](/why/next-changes/) lists what is finished and not on this commit yet.

## What may change

- **Settings, SQL commands and APIs.** Names, defaults and behavior can change from one version to the next. The project makes no promise yet to keep them.
- **The format on disk.** The project does not promise yet that a later version reads every table written by today's build. Keep the source of any data you cannot lose. A companion can always be built again from its source table.

## What you can rely on

- **Tables from 0.5.5** are read and extended in place, within the [stated limits](/reference/compatibility/#tables-written-by-05x).
- **A table that needs a newer version is refused** with an error that says so.
- **A commit lands whole or not at all,** and a query sees one version of a table from start to end.
- **The index does not approximate.** A filter or aggregate is answered exactly, checked again by the engine, or refused.
- **The license** is Apache 2.0.

## Versions

There is one line of development, the `main` branch. The version number of the Alpha is not chosen yet. This site describes one commit, shown at the foot of each page. When you report something, give the commit you built.

## Get help and report problems

Use the [issue tracker](https://github.com/indextables/indextables/issues), and see [what to include](/guides/operations/troubleshooting/#report-a-problem). There is no support contract, and no promised response time for issues.

## Security

Report a vulnerability privately, with "Report a vulnerability" on the [Security tab](https://github.com/indextables/indextables/security), not in a public issue. The project aims to acknowledge a report within 3 business days, and to agree with you on a timeline for the fix and its disclosure. Security fixes are made on `main`. Snapshots built earlier are not patched, so build again from `main` to get a fix.
