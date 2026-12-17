# Content4You

Upload one long video. Get 1-2 long-form YouTube edits and a batch of captioned vertical shorts for TikTok, Instagram Reels and YouTube Shorts, posted on schedule.

## How it fits together

```
 Browser ──► apps/web (Next.js, :3000)
               │  /api/* is proxied to the API, so cookies stay first-party
               ▼
           apps/api (Fastify, :4000) ──► Postgres (users, videos, clips, posts)
               │   presigned URLs           ▲
               │                            │
 Browser ══════╪═══ uploads straight to ══► Object storage (RustFS locally, R2/S3 in prod)
               │                            ▲
               ▼  BullMQ jobs               │ ffmpeg reads/writes
             Redis ───────────────────► apps/worker (transcribe, pick clips, render, publish)
```

| Folder | What it is | Owner |
| --- | --- | --- |
| `apps/web` | Next.js app: sign-up, upload, review and edit clips, scheduling UI | Frontend |
| `apps/api` | Fastify REST API: auth, videos, clips, social accounts, billing | Backend / Integrations |
| `apps/worker` | Background jobs: probe, transcribe, select clips, render (ffmpeg), publish | Backend / Integrations |
| `packages/shared` | **The API contract** (zod), shared enums, queue names, typed API client | Everyone, change with care |
| `packages/db` | Drizzle schema, migrations and DB client | Everyone, change with care |

### The contract

`packages/shared/src/contract.ts` lists every endpoint once: method, path, request and response schemas.
The API registers routes from it (`route(app, "getVideo", ...)`) and the web app calls them through a typed client (`api.getVideo({ params: { id } })`). If either side drifts from the contract, `pnpm typecheck` fails.

### Video pipeline

1. Web calls `createUpload`, gets a presigned URL and PUTs the file directly to storage.
2. Web calls `completeUpload`, which queues a `video-pipeline` job.
3. Worker probes the file, transcribes it, picks clips, then renders each one (9:16 crop for shorts, 1920-wide for long edits) and uploads MP4 + thumbnail.
4. Web polls `getVideo` and shows clips with download links.

Today transcription returns nothing and clip selection returns evenly spaced placeholders, so the whole flow works end to end while the real AI steps get built.

## Running it locally

You need Node 22+, pnpm 10, Docker, and ffmpeg (`brew install ffmpeg` / `apt install ffmpeg`).

```bash
pnpm install
cp .env.example .env          # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm infra:up                 # Postgres, Redis, RustFS storage in Docker
pnpm db:migrate               # create tables
pnpm dev                      # web :3000, api :4000, worker
```

Open http://localhost:3000, sign up, upload a video. Storage console: http://localhost:9001 (c4y / c4ysecret).

### Useful commands

| Command | What it does |
| --- | --- |
| `pnpm typecheck` | Type-check every package |
| `pnpm test` | Run unit tests |
| `pnpm build` | Production build of the web app |
| `pnpm db:generate` | Create a migration after editing `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Browse the database |

## Status

| Area | State |
| --- | --- |
| Auth (email + password, optional Google) | Working |
| Upload to storage, processing queue | Working |
| Render shorts (9:16) and long edits, thumbnails, downloads | Working (center crop, no captions yet) |
| Transcription | Stub, `apps/worker/src/pipeline/transcribe.ts` |
| AI clip selection | Placeholder, `apps/worker/src/pipeline/selectClips.ts` |
| Burned-in captions, speaker-tracked reframe | TODO in `apps/worker/src/ffmpeg.ts` |
| YouTube / TikTok / Instagram posting | Built (OAuth connect, scheduling, publish worker). Needs developer apps and platform reviews: [docs/integrations-setup.md](docs/integrations-setup.md) |
| Stripe billing | Built (Checkout, Billing Portal, webhook). Needs Stripe products and webhook: same doc |
