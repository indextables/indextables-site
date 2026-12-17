---
title: The access model
description: How IndexTables decides whether a session may read cached data. This area is still changing upstream.
sidebar: { order: 3 }
status: changing
lid:
  reviewed: 44c04db
  fingerprint: cecdc440e10e
  class: authored
  cites: [CORE-CACHE-GRANT, CORE-CACHE-IDENT, CORE-STO-CRED, SPARK-CAT-CRED, SPARK-CFG-CRED, SPARK-OPS-CAT, SPARK-CAT-ENT]
  docs: [core/cache/cache-design.md#Access grants]
engine: [spark, datafusion]
---

A shared cache can contain data read by other users. A cache hit still requires valid read credentials. An operation can use a grant tied to its table snapshot and storage identity for the objects the grant covers. Permission to look up a catalog name alone does not authorize the read.

A companion can need access to two locations. A grant for its index does not automatically cover every source file. Configure credentials for both the companion and the source. If storage denies access to a covered object, the read fails.

See [S3](/guides/storage/s3/), [Azure and GCS](/guides/storage/azure-gcs/) and [Unity Catalog](/guides/catalogs/unity-catalog/) for configuring credentials.
