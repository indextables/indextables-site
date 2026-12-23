---
title: Changes prepared for the Alpha
description: Features and changes of behavior that are finished on development branches and come before the public Alpha.
sidebar: { order: 4 }
status: planned
# PUBLISH-GATE next-changes: this page is for the time between two pins. When a change is on the pinned commit, move its text to the page
# named in its section and delete the section here; delete the page with the last one.
# PUBLISH-GATE next-changes, when the settings, CREATE TABLE and cache changes land: drop "Partitioned tables: not recommended yet" from guides/companions/dual-write.md
# and the matching limit in data/availability.yaml if SPARK-DW-ENT-009 then holds; review "Settings that seem to do nothing" and the
# versionAsOf defect in guides/operations/troubleshooting.md, the prefix fact in data/agent-facts.yaml, and
# data/settings-outside-registry.yaml, whose four settings the product's export then lists.
# PUBLISH-GATE next-changes, when the work on struct members lands: rewrite "Renamed nested fields" under Known defects.
lid:
  reviewed: 0b30cc4
  fingerprint: 2c094e0047b4
  class: derived
  cites: [SPARK-CFG-KEY, SPARK-CAT-DDL, CORE-FM-APP, CORE-FM-TOK, SPARK-SYNC-ICE, SPARK-DW-CAT, CORE-SRCH-CMP]
engine: [spark]
---

**Not available yet.** What this page describes is finished on development branches and comes with the next versions. The other pages of this site describe the commit named at their foot.

Two features have pages of their own: [read rows that are not synced yet](/guides/companions/unsynced-rows/) and [read tables with Polars](/guides/polars/read-tables/), which is experimental.

## Settings and options that are refused or reported

Today a setting without its `spark.indextables.` prefix is ignored with no warning.

- **A read or write option without the prefix fails** and names the key to use. A session setting without it causes one warning.
- **An unknown key** is still ignored, and the warning then names the closest known one.
- **Options of other formats.** A read option that would choose other rows or columns, such as `readChangeFeed`, `modifiedAfter` or `limit`, fails the read and says what to use instead. A write option that promises something a write here does not do, such as `txnAppId`, `isolation-level` or `delta.appendOnly`, causes one warning. Options that only tune another format are ignored.

## Searches that explain themselves

- `word~1` is not a fuzzy search. It is searched as text, and one warning says so.
- A word search on a column that is indexed as whole values finds a row only when the word is the whole value. When such a query finds nothing, one warning names the column and the setting that makes its words searchable.

## `CREATE TABLE` can start an empty table

The statement can say how the columns are indexed, before there are rows:

```sql
CREATE TABLE logs.notes (id BIGINT, body STRING) USING indextables
OPTIONS ('spark.indextables.indexing.typemap.body' = 'text')
LOCATION 's3://my-bucket/notes';

INSERT INTO logs.notes VALUES (1, 'the quick fox');
SELECT id FROM logs.notes WHERE body indexquery 'fox';
```

The table remembers its indexing settings, and the first write uses them. That write can leave them out or repeat them. A write that gives one of them another value is refused, and the error names both values. Settings of the session are not stored. See [tables by name](/guides/catalogs/tables-by-name/).

## Very long words in `text` columns

The index leaves out words at or above a length limit. The stored value is complete, so only a search for such a word is affected. You can set the limit when you write, for one column with `spark.indextables.indexing.tokenLength.<column>`, or for all with `spark.indextables.indexing.text.maxTokenLength`.

A table keeps one limit for each column. A later write that asks for another one is refused. To change it, write the rows to a new table; an overwrite of the same table keeps the limit. Do not edit the recorded limit in the table's metadata: a filter such as `column = 'value'` could then miss rows.

## Which cached rows a query reuses

Spark shares the rows of a cached table inside one application. IndexTables lets another query use them only when that query would read storage with the same verified access. A session with other credentials reads the table itself.

- **After you change a session's keys**, load the DataFrame again and then cache it. One that you collected before, or that uses the table only in a subquery, can keep returning the rows it cached earlier.
- **A custom credential provider class** gives no proof of whose credentials it returns. A cache of such a table serves only the DataFrame you cached.
- **Handing over a DataFrame hands over its cached rows,** and they outlive a permission that is revoked later. Run users who must not see each other's data in separate Spark applications.

## Iceberg

- **After a dual write**, the session that wrote sees the new rows the next time it reads the Iceberg table. Other sessions see them after `REFRESH TABLE`, or when their cached table expires. A DataFrame created before the write can still give the older rows.
- **`FROM SNAPSHOT n`** on an existing companion must name the snapshot of the last sync or an ancestor of it. A later one is refused, because the changes in between would be skipped. Once the snapshot of the last sync has expired, every `n` is refused; sync without the clause, or with `FULL`.

## Renamed fields inside a struct

Today a companion can [return wrong values](/guides/operations/troubleshooting/#known-defects) for such a field.

- **Iceberg.** If a field inside a struct was renamed, or dropped and added again, and a data file still holds the former one, `BUILD INDEXTABLES COMPANION` fails and names the column and the field. Rewrite the files with `rewrite_data_files` and `rewrite-all`, then rebuild the companion.
- **Delta with column mapping.** Such a field is read correctly. The engine applies filters on it, and an aggregate over it is not answered by the index. An `indexquery` that names it fails and says to use an ordinary filter. In `id` mode this holds for every field inside a struct. A companion of an earlier version that recorded no verified mapping refuses to read a struct column until it is rebuilt.

## Dates and times in old Spark files

Some Parquet files that Spark wrote hold old dates in another calendar. A companion recognizes such files by the marks Spark left in them.

- **Dates** before 1582-10-15 are converted when they are read. The index covers dates from September 1677. Leave a column with earlier dates out of the index with `EXCLUDE COLUMNS`; it is then read from the Parquet files.
- **Timestamps** before 1900 in such files make a read or build fail, naming the file and the column. Read the files with Spark, write them to a new location with `spark.sql.parquet.datetimeRebaseModeInWrite` and `spark.sql.parquet.int96RebaseModeInWrite` set to `CORRECTED`, and build the companion over the new files.
- **An existing companion** keeps the values it indexed until you rebuild it.
