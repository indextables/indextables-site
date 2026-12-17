---
title: The access model
description: How IndexTables decides whether a session may read cached data. This area is still changing upstream.
sidebar: { order: 3 }
status: changing
lid:
  reviewed: 44c04db
  fingerprint: 146891bd35f0
  class: authored
  cites: [CORE-CACHE-GRANT, CORE-CACHE-IDENT, CORE-STO-CRED, SPARK-CAT-CRED, SPARK-CFG-CRED, SPARK-OPS-CAT, SPARK-CAT-ENT, CORE-LOG-CACHE-601]
  docs: [core/cache/cache-design.md#Access grants]
engine: [spark, datafusion]
---

A shared cache can contain data read by other users. A cache hit still requires valid read credentials. When an operation supplies a valid grant tied to its snapshot and storage identity, the cache can use it for the objects it covers. Issuing grants from snapshot reads is still under development. Permission to look up a catalog name alone does not authorize the read.

A companion can need access to two locations. A grant for its index does not automatically cover every source file. Configure credentials for both the companion and the source. If storage denies access to a covered object, the read fails.

See [S3](/guides/storage/s3/), [Azure and GCS](/guides/storage/azure-gcs/) and [Unity Catalog](/guides/catalogs/unity-catalog/) for configuring credentials.
