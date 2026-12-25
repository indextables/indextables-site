---
title: Azure and Google Cloud Storage
description: Reading tables on Azure Blob Storage, ADLS and GCS, and indexing a source there. This release cannot write to these stores.
sidebar: { order: 2 }
lid:
  reviewed: 0b30cc4
  fingerprint: a09484e67ae3
  class: derived
  cites: [CORE-STO-LOC, CORE-STO-CFG, CORE-STO-CRED, SPARK-CFG-STO]
engine: [spark, datafusion]
---

| | Azure Blob / ADLS | Google Cloud Storage |
|---|---|---|
| Read tables | Yes | Yes |
| Write, merge, purge | Planned | Planned |
| Unity Catalog credentials | Not yet | Not yet |

For the access each operation needs, see [permissions on storage](/guides/storage/security/#permissions-on-storage).

**This release only reads there.** Every command that would write, merge or purge is refused, until writing has been tested against the real services. Write tables on S3-compatible storage or local disk.

You can still index a Delta table or a Parquet directory that lies there: keep the [companion on S3 or in a local folder](#index-a-source-on-azure-or-google-cloud).

## Azure

Locations: `abfss://container@account.dfs.core.windows.net/path`. The `abfs`, `wasb` and `wasbs` schemes are also accepted. The location must identify the storage account.

Give **one** of these:

| Authentication | Keys (`spark.indextables.azure.`) |
|---|---|
| Account key | `accountKey` |
| Connection string | `connectionString` |
| Service principal | `tenantId`, `clientId`, `clientSecret` |
| Bearer token | `bearerToken`. It is not renewed, so queries fail when it ends |

The name of the account comes from the path. The identity needs the role *Storage Blob Data Reader* on the container.

```python
import os
from pyspark.sql import SparkSession

# Keys are given when the application starts.
spark = (SparkSession.builder
  .config("spark.sql.extensions", "io.indextables.extensions.IndexTablesSparkExtensions")
  .config("spark.indextables.cache.disk.path", "/data/indextables-cache")
  .config("spark.indextables.azure.tenantId", os.environ["AZURE_TENANT_ID"])
  .config("spark.indextables.azure.clientId", os.environ["AZURE_CLIENT_ID"])
  .config("spark.indextables.azure.clientSecret", os.environ["AZURE_CLIENT_SECRET"])
  .getOrCreate())

spark.read.format("indextables") \
     .load("abfss://logs@mystorageaccount.dfs.core.windows.net/events")
```

Do not set a key with `spark.conf.set` in a running session, and tell Spark to hide it: its own pattern does not know `azure.accountKey` and `azure.connectionString`. See [keep keys out of the event log](/guides/storage/security/#keep-keys-out-of-sparks-plans-and-event-log).

Without these settings, IndexTables looks further, in this order:

1. The settings of Hadoop's Azure connector, `spark.hadoop.fs.azure.*`. A cluster that already reads the account this way needs nothing else.
2. The environment variables of the process, such as `AZURE_STORAGE_ACCOUNT_KEY`, on the driver and on every executor.
3. The managed identity of the machine.

To use two accounts in one session, give Hadoop's names, which hold the account: `spark.hadoop.fs.azure.account.key.<account>.dfs.core.windows.net`.

Companion sources on Azure accept an account key or a connection string under `companion.parquet.azure.*`. Other forms for sources are deferred.

## Google Cloud Storage

Locations: `gs://bucket/path`.

```python
spark.conf.set("spark.indextables.gcp.credentialsFile", "/secrets/gcs-key.json")   # a path, not a key

spark.read.format("indextables").load("gs://my-bucket/events")
```

Give a service-account key **file**, which must be on the driver and on every executor. The account needs the role *Storage Object Viewer* on the bucket. An inline key under `gcp.serviceAccountKey` is refused with an error, so that an ignored key can never cause a different identity to be used silently.

Existing `fs.gs.*` Hadoop settings are used when no IndexTables key overrides them. Without either, the default credentials of Google Cloud apply: the file that `GOOGLE_APPLICATION_CREDENTIALS` names, the login of the `gcloud` tool, or the service account of the machine.

## Index a source on Azure or Google Cloud

The session needs the credentials of both places, here S3 for the companion and Azure for the source:

```sql
BUILD INDEXTABLES COMPANION FOR DELTA 'abfss://data@myaccount.dfs.core.windows.net/events'
  AT LOCATION 's3://my-bucket/indexes/events';
```

## Not supported

HDFS is not supported.
