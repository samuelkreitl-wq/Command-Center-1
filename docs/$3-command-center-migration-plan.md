# $3 Command Center consolidation plan

## Workspace inventory

- `artifacts/api-server`: reusable Express 5 API service with structured logging, CORS, JSON parsing, `/api` routing, and a health endpoint.
- `lib/api-spec`: existing OpenAPI source of truth with code generation configured.
- `lib/api-client-react` and `lib/api-zod`: generated-client and generated-validation foundations.
- `lib/db`: Drizzle/PostgreSQL package scaffold; no application tables exist yet.
- `artifacts/mockup-sandbox`: reusable component preview server for canvas work; it is not a product surface and will remain an internal design utility.
- No other application pages, feature modules, authentication implementation, database models, or third-party connections were present to migrate.

## Consolidation decisions

1. Create exactly one deployable React/Vite website at the root preview path and use the existing API server as its only backend.
2. Use one Clerk-managed login for all user-facing routes and protect application data by the authenticated user.
3. Use the existing OpenAPI → generated React Query/Zod pipeline for the Command Center data contract.
4. Use one PostgreSQL schema for the user's dashboard, projects, research, money items, BTC15 entries, sports picks, decisions, files metadata, browser sessions, terminal sessions, and AI conversations.
5. Represent the requested capabilities as modules within one shared shell and navigation system, with the home page aggregating cross-module summaries.
6. Implement real persistence and safe in-app actions first. External AI, browser automation, terminal execution, and file bytes will be represented by backend-safe records until a corresponding authorized integration or storage service is connected; no fake external results will be shown as real.

## Execution order

1. Provision Clerk and create the single web artifact.
2. Expand the OpenAPI contract and regenerate typed clients.
3. Launch the frontend design build immediately after codegen.
4. In parallel, define the unified database schema, seed a small set of clearly labeled starter records, and implement authenticated API routes.
5. Join and integrate the frontend, restart workflows, run typechecks/build checks, and verify the main routes and persistence through the preview.

## Acceptance criteria

- One URL opens one website named `$3 Command Center`.
- Signed-out users see a branded landing page and one sign-in path.
- Signed-in users see one persistent navigation shell and all requested modules.
- Command Center aggregates live data from the shared backend.
- Core create/update actions persist, reload, and remain scoped to the signed-in user.
- Desktop and mobile layouts are usable.
- The API, generated clients, database schema, and frontend compile cleanly.