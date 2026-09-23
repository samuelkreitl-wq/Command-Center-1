---
name: Portable system builder
description: Durable architecture decisions for the local system-construction slice.
---

The platform foundation uses generic metadata rather than domain-specific tables. A system owns entities; entities own fields and records; relationships, views, dashboards, change history, and settings remain platform primitives.

**Why:** The product goal is a system-building environment, not a fixed finance, project, or operations application. Domain features must be expressible as portable user-created definitions.

**How to apply:** Keep the local SQLite store and portable export format generic. Treat browser-local state as an offline continuity fallback, and keep remote providers outside the core runtime.