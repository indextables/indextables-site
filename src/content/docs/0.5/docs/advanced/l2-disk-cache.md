---
title: "L2 Disk Cache"
description: "Set up and monitor the IndexTables 0.5.x disk cache, which keeps cached index data across JVM restarts."
slug: 0.5/docs/advanced/l2-disk-cache
legacy: true
pagefind: false
lid:
  class: authored
---

The performance figures on this page apply to IndexTables 0.5.x and were not measured again for the current release.

Persistent NVMe caching for 10-50x faster repeated queries.

## Auto-Detection

Disk cache is **automatically enabled** when `/local_disk0` is detected (Databricks/EMR NVMe storage).

## Configuration

```scala
// Explicitly enable/disable
spark.conf.set("spark.indextables.cache.disk.enabled", "true")

// Cache path
spark.conf.set("spark.indextables.cache.disk.path",
  "/local_disk0/tantivy4spark_slicecache")

// Maximum size (0 = auto, uses 2/3 available disk)
spark.conf.set("spark.indextables.cache.disk.maxSize", "100G")

// Compression (lz4, zstd, none)
spark.conf.set("spark.indextables.cache.disk.compression", "lz4")
spark.conf.set("spark.indextables.cache.disk.minCompressSize", "4K")

// Manifest sync interval (seconds)
spark.conf.set("spark.indextables.cache.disk.manifestSyncInterval", "30")

// Write queue mode: "size" (byte-based backpressure) or "fragment" (bounded slots)
spark.conf.set("spark.indextables.cache.disk.writeQueue.mode", "size")

// Write queue capacity: byte limit (size mode) or slot count (fragment mode)
spark.conf.set("spark.indextables.cache.disk.writeQueue.capacity", "1G")

// Drop query-path writes instead of blocking when the queue is full
spark.conf.set("spark.indextables.cache.disk.dropWritesWhenFull", "true")
```

## Monitoring

```sql
DESCRIBE INDEXTABLES DISK CACHE;
```

## Flushing

```sql
FLUSH INDEXTABLES DISK CACHE;
```

## Benefits

- **Persistent**: Survives JVM restarts
- **Fast**: NVMe speeds vs S3 latency
- **Automatic**: No manual warming needed
- **Compressed**: LZ4 reduces storage usage

## When NOT to Use

- Spinning disk systems (no benefit, may hurt performance)
- Ephemeral clusters with no local storage
- One-time queries (cache won't be reused)

## To Disable

```scala
spark.conf.set("spark.indextables.cache.disk.enabled", "false")
```
