---
title: Security and data handling
description: Where data and credentials go, which storage permissions each operation needs, what is kept out of logs, and how access is decided.
sidebar: { order: 4 }
lid:
  reviewed: aa00f0b
  fingerprint: 96401f755366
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

**An index contains data.** A companion stores words and values from its source. Searches, counts and other aggregates can answer from the companion's files alone. `EXCLUDE COLUMNS` leaves a column out of the index. Queries can still retrieve that column when they have access to the source files.

**Files are not encrypted by IndexTables.** Use the encryption of your storage service and of your local disks. The disk cache stays after a restart; empty it with `FLUSH INDEXTABLES DISK CACHE`, or remove the directory while no process uses it.

IndexTables opens connections only to what you configure: storage, a catalog, a credential service, and an OpenTelemetry collector if you name one.

## Who may read what

IndexTables has no users, roles, or row and column rules of its own. Access to a table is access to its storage.

- Permission to look up a name in a catalog does not give permission to read the table.
- A companion does not enforce the source table's catalog row filters or column masks, even when it reads from the source files. Give access to the companion's location only to people who may see every row and column of the source. Apply the same rule to a table written as a copy of protected data.
- How a shared cache checks a session's permission is described under [the access model](/guides/storage/access-model/).

## Permissions on storage

Give each job the least it needs.

| Operation | List | Read | Write | Delete |
|---|---|---|---|---|
| Queries, `DESCRIBE`, prewarm | Yes | Yes | | |
| Writes, `MERGE SPLITS`, `CHECKPOINT`, `DROP PARTITIONS`, companion sync | Yes | Yes | Yes | Only under `_transaction_log/_ixt_pending_writes/` |
| `PURGE`, `TRUNCATE TIME TRAVEL` | Yes | Yes | Yes | Yes |
| The source of a companion, for syncs and queries | Yes | Yes | | |

On S3 these are `s3:ListBucket`, `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject`. Large uploads also use `s3:AbortMultipartUpload`. With KMS encryption, a writer also needs `kms:GenerateDataKey` and `kms:Decrypt` on the key, and a reader `kms:Decrypt`.

**Do not leave out the writer's delete permission.** A write puts a small marker under `_transaction_log/_ixt_pending_writes/` and deletes it at its end. While a marker is fresh, about 13 hours, a purge deletes no index file. If the writer cannot delete its marker, each write holds the purge back for that time, and a table that is written more often never gets rid of a file.

The policy of a writer on S3:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {"Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": ["arn:aws:s3:::my-bucket"],
     "Condition": {"StringLike": {"s3:prefix": ["tables/events", "tables/events/*"]}}},
    {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:AbortMultipartUpload"],
     "Resource": ["arn:aws:s3:::my-bucket/tables/events/*"]},
    {"Effect": "Allow", "Action": ["s3:DeleteObject"],
     "Resource": ["arn:aws:s3:::my-bucket/tables/events/_transaction_log/_ixt_pending_writes/*"]}
  ]
}
```

With a policy that allows listing for one prefix only, set `spark.indextables.aws.region`. Without it, IndexTables asks S3 for the bucket's region, which this policy does not allow.

Before its first commit to an S3 store, a process writes and deletes a small object named `_indextables_conditional_put_probe_…` in the table's location. It tests whether the store can refuse to overwrite a file. Bucket rules that allow only certain names must allow this one.

## Credentials

- **Give them when the application starts, never in a running session.** See [below](#keep-keys-out-of-sparks-plans-and-event-log).
- Take them from an instance role, a secret store or [Unity Catalog](/guides/catalogs/unity-catalog/). [S3](/guides/storage/s3/#credentials) and [Azure and GCS](/guides/storage/azure-gcs/) list every way.
- They are never accepted as table properties, so they cannot be stored in a table. A location with a password in it, such as `s3://key:secret@bucket/`, is refused.
- When a credential provider fails, the operation fails. It never falls back to another identity.

## Keep keys out of Spark's plans and event log

IndexTables hides credentials in its own messages, plans and command output: settings whose name contains a word such as `secret`, `password`, `token`, `credential` or `accessKey` are printed as `***REDACTED***`. User names and passwords in URLs, and secret parameters such as a SAS signature, are replaced too.

**Spark prints settings itself**, in `EXPLAIN` output and, while `spark.eventLog.enabled` is `true`, in the event log that the history server reads. IndexTables cannot change that. So:

1. **Give keys when the application starts**: in the cluster's Spark configuration, in `spark-defaults.conf`, or through a credential provider or an instance role.
2. **Tell Spark which settings to hide.** Its own pattern does not know every name. Set this at start, too; Spark refuses to change it later:

   ```text
   spark.redaction.regex  (?i)secret|password|token|access[.]?key|account[.]?key|private[.]?key|connection[.]?string|credential|[.]sas[.]|[.]headers?[.]
   ```

3. **Do not set a key with `spark.conf.set` or SQL `SET`** in a running session. Spark then writes it in plain text into the event log with every job, whatever the pattern is. In most notebooks `SparkSession.builder.config(…).getOrCreate()` does the same, because a session is already running.
4. **Do not write a key into a SQL statement.** Spark prints the statement, also when IndexTables refuses it.

Spark's own pattern misses, for example, `spark.indextables.azure.accountKey`, `spark.indextables.azure.connectionString`, `spark.indextables.iceberg.credential`, `spark.hadoop.fs.azure.account.key.<account>` and `spark.sql.catalog.<catalog>.credential`. The pattern above covers them.

With the pattern set, a key given at start is hidden in the event log. A key in `CREATE TABLE … OPTIONS (…)` is shown all the same.

Other things that logs can show:

- Bucket names, paths, table names and column names appear in errors and logs.
- The text of a **query** is in Spark's own logs, UI and event log, as for any Spark query.
- A credential provider you wrote yourself decides what its own error messages say.

[Query traces](/guides/operations/profiling/) leave out search text, literals and partition values, unless the session sets `observability.collect.literals`.

## Search text from users

Search text is data. Bind it as a parameter, as in [these examples](/start/agents/#pass-search-text-as-a-parameter), so that it cannot change the SQL statement. It is still a query in the [search syntax](/guides/query/indexquery/), so a user can use operators and name other columns of the same table. If that matters, search one fixed column and put the text in double quotes with `"` and `\` escaped.

## Reporting a vulnerability

Use [private vulnerability reporting](https://github.com/indextables/indextables/security) on the product repository, not a public issue.
