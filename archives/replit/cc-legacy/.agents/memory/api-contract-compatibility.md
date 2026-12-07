---
name: API contract compatibility
description: OpenAPI integer schemas can emit Zod 4 helpers in this workspace's Zod 3 runtime.
---

When extending the OpenAPI contract, prefer numeric schemas without an integer format unless the validator/runtime versions are upgraded together.

**Why:** The installed generator emitted `z.int()`, which the workspace's Zod 3 runtime does not provide and caused library typecheck failure.

**How to apply:** After every contract change, run codegen and the library typecheck before using generated hooks or route schemas.