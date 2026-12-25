---
title: The access model
description: How IndexTables decides whether a session may read cached data. This area is still changing upstream.
sidebar: { order: 3 }
status: changing
lid:
  reviewed: 0b30cc4
  fingerprint: c08f166672de
  class: authored
  cites: [CORE-CACHE-GRANT, CORE-CACHE-IDENT, CORE-STO-CRED, SPARK-CAT-CRED, SPARK-CFG-CRED, SPARK-OPS-CAT, SPARK-CAT-ENT, CORE-LOG-CACHE-601, CORE-SCAN-SES-015, SPARK-RD-PLAN-7404]
  docs: [core/cache/cache-design.md#Access grants]
engine: [spark, datafusion]
---

A shared cache can contain data read by other users. A cache hit still requires valid read credentials.

The proof of access is a successful read of the table's transaction log from storage with the caller's own credentials. It covers the files that the table's snapshot lists, so the cache can serve them to that caller without asking storage about each one. Without such a proof, access to each object is checked. If storage later refuses a covered object, the proof ends. Permission to look up a catalog name alone does not authorize the read.

Access is checked again when a plan is reused. Running a DataFrame that was created earlier checks the current credentials before it reads the table, also when the table's data is in IndexTables' own cache.

**Rows that Spark itself has cached are different.** Rows kept by `cache()`, `persist()` or `CACHE TABLE` outlive a permission that is revoked later, and whoever gets the DataFrame gets its rows. After you change a session's keys, load a DataFrame again. Run users who must not see each other's data in separate Spark applications. See [rows that Spark has cached](/concepts/concurrency/#rows-that-spark-has-cached).

A companion can need access to two locations. A grant for its index does not automatically cover every source file. Configure credentials for both the companion and the source. If storage denies access to a covered object, the read fails.

See [S3](/guides/storage/s3/), [Azure and GCS](/guides/storage/azure-gcs/) and [Unity Catalog](/guides/catalogs/unity-catalog/) for configuring credentials.
