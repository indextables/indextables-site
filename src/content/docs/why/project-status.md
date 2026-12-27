---
title: Project status
description: What Alpha means for IndexTables, what may change, what you can rely on, where to report a problem, and how versions and security fixes work.
sidebar: { order: 3 }
lid:
  reviewed: aa00f0b
  fingerprint: ed51cd7e2f69
  class: derived
  cites: [SPARK-NB-PKG, CORE-TF-PROT, CORE-TF-CMT, CORE-LOG-SNAP, SPARK-RD-ACC, SPARK-RD-AGG, CORE-TAIL, CORE-QRY-PAT]
  docs: [high-level-design.md#Wire compatibility at the latest format]
engine: [spark, datafusion]
---

The current release is **`0.7.0-alpha.1`**. It is the first release of a new implementation, and it follows IndexTables 0.5.x. Get it from the [release page on GitHub](https://github.com/indextables/indextables/releases/tag/v0.7.0-alpha.1); [Install](/start/install/) has the steps. There is no Maven, PyPI or crates.io package.

## What Alpha means here

**Use this release to try IndexTables with data that you can create again.** Settings, messages and formats can still change.

- Features marked *Available* on the [availability page](/reference/availability/) work, within the limits shown.
- The [known limits](/reference/known-limits/) name the cases in which a result can be wrong or incomplete without an error, and what can lose data. Read them before you rely on a result.
- A [companion](/guides/companions/overview/) to a table you keep is the safest way to start: it does not change your table, and you can build it again at any time.

## What is not in this release

- **Writing to Azure or Google Cloud.** Tables there can be read. Writing is held back until it has been tested against the real services.
- **Changing single rows** of a standalone table. Keep such data in Delta or Iceberg, with a companion.
- **Reading an older version** of a table from Spark. [Copy the table](/guides/maintenance/undo/) if you may need it.
- **Spark 3.5.0 to 3.5.2, 4.0 and 4.1.** They do not work yet. Databricks has not been tested. See [Spark versions](/reference/compatibility/#other-spark-versions).
- **Statements that name an Iceberg table on Spark 4.2.** They wait for Iceberg to publish a runtime for that version. Use Spark 3.5 for them.
- **General patterns through the index.** The engine itself evaluates most `LIKE` patterns and regular expressions in ordinary filters.
- **A finished Python package.** [Polars support](/guides/polars/read-tables/) is experimental and built from source. It reads tables and computes aggregates; writing from Polars is not in this Alpha.

## What may change

- **Settings, SQL commands and APIs.** Names, defaults and behavior can change from one version to the next. The project makes no promise yet to keep them.
- **The format on disk.** The project does not promise yet that a later version reads every table written by this one. Keep the source of any data you cannot lose. A companion can always be built again from its source table.

## What you can rely on

- **Tables from 0.5.x** are read and extended in place, within the [stated limits](/reference/compatibility/#tables-written-by-05x). Companions of Iceberg tables must be built again.
- **A table that needs a newer version is refused** with an error that says so.
- **A commit lands whole or not at all,** and a query sees one version of a table from start to end.
- **The index does not estimate.** A filter or aggregate is answered from exact data, checked again by the engine, or refused. The [few exceptions](/reference/known-limits/) are listed.
- **The license** is Apache 2.0.

## Versions

Versions with a suffix such as `-alpha.1` are pre-releases. During that time this site is at `preview.indextables.io`. It moves to `www.indextables.io` with the first release without such a suffix. The site describes one release and names, at the foot of each page, the commit it was checked at.

Version numbers go on from those of the earlier implementation, IndexTables 0.5.x. Both are in the same repository: its former name was `indextables_spark`. The code of 0.5.x is on the branch [`0.5.x`](https://github.com/indextables/indextables/tree/0.5.x), and the old releases and tags stay where they were.

Development goes on in the `main` branch. When you report something, give the release, or the commit you built.

## Get help and report problems

Use the [issue tracker](https://github.com/indextables/indextables/issues), and see [what to include](/guides/operations/troubleshooting/#report-a-problem). There is no support contract, and no promised response time for issues.

## Security

Report a vulnerability privately, with "Report a vulnerability" on the [Security tab](https://github.com/indextables/indextables/security), not in a public issue. The project aims to acknowledge a report within 3 business days, and to agree with you on a timeline for the fix and its disclosure. Fixes are made on `main`; an earlier alpha is not patched.
