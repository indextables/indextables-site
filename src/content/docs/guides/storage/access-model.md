---
title: The access model
description: How IndexTables decides whether a session may read cached data. This area is still changing upstream.
sidebar: { order: 3 }
status: changing
lid:
  reviewed: 03d51a0
  fingerprint: 6fdf9ee0c503
  class: authored
  cites: [CORE-CACHE-GRANT, CORE-CACHE-IDENT, CORE-STO-CRED, SPARK-CAT-CRED, SPARK-CFG-CRED, SPARK-OPS-CAT, SPARK-CAT-ENT, CORE-LOG-CACHE-601, CORE-SCAN-SES-015, SPARK-RD-PLAN-7404]
  docs: [core/cache/cache-design.md#Access grants]
engine: [spark, datafusion]
---

A shared cache can contain data read by other users. A cache hit still requires valid read credentials.

The proof of access is a successful read of the table's transaction log from storage with the caller's own credentials. It covers the files that the table's snapshot lists, so the cache can serve them to that caller without asking storage about each one. Without such a proof, access to each object is checked. If storage later refuses a covered object, the proof ends. Permission to look up a catalog name alone does not authorize the read.

Access is checked again when a plan is reused. Running a DataFrame that was created earlier checks the current credentials before it returns anything, even when the answer could come from memory.

A companion can need access to two locations. A grant for its index does not automatically cover every source file. Configure credentials for both the companion and the source. If storage denies access to a covered object, the read fails.

See [S3](/guides/storage/s3/), [Azure and GCS](/guides/storage/azure-gcs/) and [Unity Catalog](/guides/catalogs/unity-catalog/) for configuring credentials.
