---
title: Link a source table to its companion
description: Set, name, regionalize and remove the companion links on Delta and Iceberg source tables.
sidebar: { order: 8 }
status: available
lid:
  reviewed: 44c04db
  fingerprint: "377628764347"
  class: derived
  cites: [SPARK-OPS-LINK, CORE-CAT-LINK, SPARK-OPS-CAT-4901, SPARK-OPS-CAT-4902, SPARK-OPS-CAT-4903, SPARK-OPS-CAT-4904, SPARK-OPS-CAT-4905, SPARK-OPS-CAT-4908, SPARK-OPS-CAT-4909, SPARK-OPS-CAT-4910, SPARK-OPS-CAT-4911, SPARK-OPS-CAT-4912, SPARK-OPS-CAT-4913, SPARK-OPS-CAT-4914, SPARK-OPS-CAT-4916, SPARK-OPS-CAT-4917, SPARK-OPS-CAT-4918, SPARK-OPS-CAT-4919, SPARK-OPS-CAT-5001, SPARK-OPS-CAT-5002, SPARK-OPS-CAT-5003, SPARK-OPS-CAT-5004, SPARK-OPS-CAT-5005, SPARK-OPS-CAT-5006, SPARK-OPS-CAT-5008, SPARK-OPS-CAT-5009, SPARK-OPS-CAT-5010, SPARK-OPS-CAT-4906, SPARK-OPS-CAT-4907, SPARK-OPS-CAT-5007, SPARK-DW-TGT-002]
  docs: [high-level-design.md#Key Design Decisions, spark/operations/operations-design.md#Companion links, spark/catalog/catalog-design.md#Companion Tables and the IndexTables Catalog, core/catalog-entry/catalog-entry-design.md#Companion Links]
engine: [spark]
---

A **companion link** is metadata on a Delta or Iceberg source table that names an IndexTables companion. The source table stores the link; the companion's log records the source location and format it indexes. When the two do not agree, lookup fails instead of opening the wrong companion.

## Link and unlink

`LINK` records the companion root on the source table. Give the root of the companion table itself:

```sql
LINK INDEXTABLES COMPANION 's3://my-bucket/indexes/events/_indextables'
  TO prod.logs.events;
```

An unnamed link writes `indextables.companion.indexroot` and sets `indextables.companion.tableroot.relativepath` to `.`. The root must be a storage root location, not a path beneath the companion table. The command checks the source provider and location, reads the companion log, and verifies that the companion was built from this source table, including its table identity.

Remove the default link without deleting or changing anything under the companion root:

```sql
UNLINK INDEXTABLES COMPANION FROM prod.logs.events;
```

Both statements can end in `DRY RUN`. `LINK` resolves and validates the source and companion without changing table properties. `UNLINK` resolves the source and selected property but does not inspect or validate the companion. Results include the status, source table, selected property and value; statuses include `success`, `no_action` and `dry_run`.

The complete statement forms are:

```text
LINK INDEXTABLES COMPANION '<companion root>' TO <source table>
  [NAME '<link name>'] [REGION '<region>'] [DRY RUN]

UNLINK INDEXTABLES COMPANION FROM <source table>
  [NAME '<link name>'] [REGION '<region>'] [DRY RUN]
```

The optional clauses must appear in that order. A region contains only lowercase letters, digits and hyphens; a link name is 1–64 characters and contains only lowercase letters, digits, `_` and `-`. An invalid region or link name is a parser error that names the value and its allowed form.

`LINK` without `REGION` writes the unqualified property. If a regional property already applies to the session, that regional link continues to take precedence and the command logs a warning naming the regional key, not its value.

## Named links and regions

A source table can have a default link and named links. Configure an IndexTables catalog with the link name to select that companion:

```text
spark.sql.catalog.idx=io.indextables.catalog.IndexTablesCatalog
spark.sql.catalog.idx.companion.link=preview
```

Then query the source name under that catalog:

```sql
SELECT ts, message
FROM idx.prod.logs.events
WHERE message indexquery 'timeout';
```

`LINK ... NAME 'preview'` records the named link without changing the default link or the source table's relative-path property. The named catalog option selects the link for names under that IndexTables catalog; a query predicate does not choose a link.

Regional roots can be registered for default or named links:

```sql
LINK INDEXTABLES COMPANION 's3://indexes/eu/events/_indextables'
  TO prod.logs.events NAME 'preview' REGION 'eu-west-1';

UNLINK INDEXTABLES COMPANION FROM prod.logs.events
  NAME 'preview' REGION 'eu-west-1';
```

The catalog uses the regional property when a region-specific link applies; otherwise it uses the corresponding unqualified default or named link.

## Catalogs and supported reads

The lookup catalog resolves `<IndexTables catalog>.<source catalog>.<namespace>.<table>` through Spark's catalog manager. The source can be in the session catalog, Unity Catalog or an Iceberg REST catalog, provided it resolves to a Delta or Iceberg table carrying the link properties. For example, `idx.prod.logs.events` follows the source table `prod.logs.events` in the `prod` source catalog. Reading `prod.logs.events` under its own name is not rerouted.

A lookup name can also target an eligible [Delta dual write](/guides/companions/dual-write/). A direct companion table entry by its own name is a separate registration path. Link lookup does not support Parquet source tables.

## Refusals and limits

- `LINK` refuses a source provider other than Delta or Iceberg, a root that is not a storage root location, or a companion that has not recorded its source identity.
- The source location and provider must match the companion's recorded source roots and format. A table clone, a different table at the same location, or a companion built from a different source fails link validation. An invalid companion-root location fails with `invalid-location`; a missing or unsupported source location/provider fails with `invalid-link`; a missing companion table is `table-not-found`; a non-companion table or source-root/format mismatch is `link-mismatch`. A missing source identity requires syncing the companion first, while a table-identity mismatch names both IDs and says the companion must be rebuilt.
- A source table copy cannot be linked to the companion built from the original table with `LINK`; the error directs the operator to connect a copy using `ALTER TABLE`. `LINK` and `UNLINK` require a source catalog implementing Spark's `TableCatalog`; a different catalog type or an IndexTables catalog fails with an unsupported-operation error naming the catalog.
- A source with no applicable link fails lookup with the expected property keys, full source-table name and an `ALTER TABLE … SET TBLPROPERTIES` hint. A missing named link also identifies the catalog link name and suggests `LINK ... NAME`.
- A default `LINK` refuses existing non-empty default or regional link properties when the relative-path property is not exactly `.`. Rewrite the existing properties to full companion roots with relative path `.` before linking.
- The lookup catalog refuses source path identifiers such as `delta.\`/warehouse/events\`` and source-table version or timestamp reads (`VERSION AS OF`, `TIMESTAMP AS OF`).
- `LINK` and `UNLINK` refuse a source table name containing `/` before loading it.
- An IndexTables lookup catalog cannot use another IndexTables catalog as its source catalog.
- Choose the link on the catalog. Passing `companion.link` as a scan or write option fails planning, even when the value matches the catalog's. Reads and commands validate the resolved link against each companion snapshot used to plan a scan or commit. Reading directly by root does not look up source link properties.
- For external Delta tables on S3-compatible storage in open-source Unity Catalog, Spark 4.2 with connector 0.7.0 supports property changes with the required permissions and successful read-back. Spark 3.5 with connector 0.2.1 can read an existing link but cannot change it with `LINK` or `UNLINK`.

`UNLINK` removes only the selected source-table property. It does not inspect, validate, delete or alter the companion.

For the catalog setup and name-resolution model, see the [companion lookup catalog](/guides/catalogs/companion-lookup/).
