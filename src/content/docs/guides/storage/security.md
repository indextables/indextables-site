---
title: Security and data handling
description: Where data and credentials go, which storage permissions each operation needs, what is kept out of logs, and how access is decided.
sidebar: { order: 4 }
lid:
  reviewed: 03d51a0
  fingerprint: b55d65ef8493
  class: derived
  cites: [SPARK-CFG-RED, SPARK-CFG-CRED, SPARK-CFG-KEY-007, CORE-STO-CRED, CORE-STO-OP, CORE-OBS-SEC, CORE-OBS-OTL, CORE-CACHE-L2, SPARK-CAT-CRED, SPARK-RD-IQ, SPARK-SYNC-ICE]
engine: [spark, datafusion]
---

IndexTables is a library. It runs inside your Spark or DataFusion processes, with the identity and the network access of those processes. There is no IndexTables server and no account.

## Where data goes

| Place | What is there | Who can read it |
|---|---|---|
| The table's location | Index files, which contain the indexed values and, for a standalone table, the rows; and the transaction log, with column names, partition values and the smallest and largest values of columns | Whoever can read that storage |
| A companion's source | Your rows, unchanged | Whoever can read that storage |
| Local disk of each executor | The [disk cache](/guides/operations/caches-and-prewarm/), and working files during writes and merges | Whoever can read that directory |
| Memory of each process | Caches and results | The process |

**An index contains data.** A companion does not copy your rows, but the words and values of the indexed columns are in its files. Protect the companion's location as you protect the source. Leave a sensitive column out of the index with `EXCLUDE COLUMNS`.

**Files are not encrypted by IndexTables.** Use the encryption of your storage service and of your local disks. The disk cache stays after a restart; empty it with `FLUSH INDEXTABLES DISK CACHE`, or remove the directory while no process uses it.

IndexTables opens connections only to what you configure: storage, a catalog, a credential service, and an OpenTelemetry collector if you name one.

## Who may read what

IndexTables has no users, roles, or row and column rules of its own. Access to a table is access to its storage.

- Permission to look up a name in a catalog does not give permission to read the table.
- Access rules that a catalog places on a source table, such as row filters or column masks, are not copied to a companion. Give the companion's location only to people who may see everything in it.
- How a shared cache checks a session's permission is described under [the access model](/guides/storage/access-model/).

## Permissions on storage

Give each job the least it needs.

| Operation | List | Read | Write | Delete |
|---|---|---|---|---|
| Queries, `DESCRIBE`, prewarm | Yes | Yes | | |
| Writes, `MERGE SPLITS`, `CHECKPOINT`, `DROP PARTITIONS`, companion sync | Yes | Yes | Yes | Advised: without it they work, but leave small working files behind |
| `PURGE`, `TRUNCATE TIME TRAVEL` | Yes | Yes | Yes | Yes |
| The source of a companion, for syncs and queries | Yes | Yes | | |

On S3 these are `s3:ListBucket`, `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject`. Large uploads also use `s3:AbortMultipartUpload`.

Before its first commit to an S3 store, a process writes and deletes a small object named `_indextables_conditional_put_probe_…` in the table's location. It tests whether the store can refuse to overwrite a file. Bucket rules that allow only certain names must allow this one.

## Credentials

- Take them from an instance role, a secret store or [Unity Catalog](/guides/catalogs/unity-catalog/). [S3](/guides/storage/s3/#credentials) and [Azure and GCS](/guides/storage/azure-gcs/) list every way.
- They are never accepted as table properties, so they cannot be stored in a table. A location with a password in it, such as `s3://key:secret@bucket/`, is refused.
- When a credential provider fails, the operation fails. It never falls back to another identity.

## What is kept out of logs

Settings whose name contains a word such as `secret`, `password`, `token`, `credential` or `accessKey` are printed as `***REDACTED***`. This covers logs, error messages, command output, and query plans. User names and passwords in URLs, and secret parameters such as a SAS signature, are replaced too.

What this does not cover:

- Bucket names, paths, table names and column names appear in errors and logs.
- The text of a **query** is in Spark's own logs, UI and event log, as for any Spark query.
- A credential provider you wrote yourself decides what its own error messages say.

[Query traces](/guides/operations/profiling/) leave out search text, literals and partition values, unless the session sets `observability.collect.literals`.

## Search text from users

Search text is data. Bind it as a parameter, as in [these examples](/start/agents/#pass-search-text-as-a-parameter), so that it cannot change the SQL statement. It is still a query in the [search syntax](/guides/query/indexquery/), so a user can use operators and name other columns of the same table. If that matters, search one fixed column and put the text in double quotes with `"` and `\` escaped.

## Reporting a vulnerability

Use [private vulnerability reporting](https://github.com/indextables/indextables/security) on the product repository, not a public issue.
