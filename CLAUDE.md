# Working in this repo

pnpm + Turborepo monorepo. See README.md for the architecture and how to run it.

## Parallel work: who owns what

Several people/agents work here at once. Stay inside your area and keep PRs small.

- **Frontend**: `apps/web/**`
- **Backend (processing)**: `apps/worker/src/pipeline/**`, `apps/worker/src/ffmpeg.ts`, `apps/api/src/routes/videos.ts`, `apps/api/src/routes/clips.ts`
- **Integrations (social posting, billing)**: `apps/api/src/routes/integrations.ts`, the `publish-post` worker, new files under `apps/api/src/integrations/**` and `apps/worker/src/publish/**`
- **Shared, change with care**: `packages/shared/**` (API contract) and `packages/db/**` (schema). Changes here affect everyone: keep them additive (new endpoints, new optional fields, new columns), never rename or remove in the same PR as other work, and call it out in the PR description.

Look for `TODO(frontend)`, `TODO(backend)` and `TODO(integrations)` markers for the next tasks.

## Rules

- Every endpoint is defined in `packages/shared/src/contract.ts` first, then implemented with `route(app, "<name>", ...)` in the API. Never hand-write fetch calls in the web app; use `api.<name>()` from `apps/web/src/lib/api.ts`.
- Every DB query on customer data filters by `workspaceId` (multi-tenant). Use `requireUser()` to get it.
- Schema changes: edit `packages/db/src/schema.ts`, run `pnpm db:generate`, commit the migration.
- Video files never pass through the API. Use presigned URLs.
- Social OAuth tokens are stored encrypted (`TOKEN_ENCRYPTION_KEY`), never plaintext.
- In `packages/*`, use extensionless relative imports (`./contract`, not `./contract.js`); Next.js compiles these packages from source.
- Before opening a PR: `pnpm typecheck && pnpm test && pnpm build`.
