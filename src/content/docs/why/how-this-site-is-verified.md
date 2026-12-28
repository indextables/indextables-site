---
title: How this site is verified
description: Every statement about the product is tied to a requirement at a known commit of the product repository.
sidebar: { order: 5 }
lid:
  reviewed: 532725d
  fingerprint: 33e6ee9eedc6
  class: authored
  cites: [SPARK-CFG-REG]
---

IndexTables is built with [Linked-Intent Development](https://github.com/jszmajda/lid). The product's behavior is written down as several thousand one-line requirements. Each requirement has an ID and a marker showing whether it is implemented, open or deferred.

This site is built the same way and is linked to those requirements.

## What that means for a reader

- **Each page lists what it rests on.** At the foot of a documentation page, "Verified against" shows the requirement groups the page was written from and the product commit it was checked at.
- **Status is computed.** [Availability](/reference/availability/) combines the markers with the roadmap. A feature can be partial when work has started and some requirements are implemented. A badge does not name every limit; the [known limits](/reference/known-limits/) do. A registered setting alone does not mean the feature is ready.
- **Moving facts are generated.** The [configuration reference](/reference/configuration/) is produced from the product's key registry. It is the place to look up a default. Other pages state one only where not knowing it would cost you rows or data.
- **What a user sees comes from the product's user documentation** at the same commit, its list of known limits included.
- **Changes upstream flag pages here.** When a requirement a page cites changes, the page is listed for review before the site moves to the newer product commit.

## What that means for an agent

Start with [For AI agents](/start/agents/). Every page is also plain Markdown: add `.md` to its address. [`/llms.txt`](/llms.txt) lists all pages and [`/llms-full.txt`](/llms-full.txt) holds the documentation in one file. The Markdown carries the page's status, engines and cited requirement IDs, so a statement can be checked against its source.

## What is not claimed

- Performance figures for the current version. They will be added when they have been measured on a release.
- Areas the product team is still changing. Those pages are marked "Still changing" and state only what is settled.

The requirement groups and their counts are listed under [Specifications](/reference/specifications/).
