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
3. Worker probes the file, transcribes it (Deepgram, word timestamps), asks Claude for the best shorts and 1-2 long-form edits, then renders each one and uploads MP4 + thumbnail. Shorts are 1080x1920 with the crop following the speaker and word-by-word captions burned in. Long edits are 1920x1080 with tangents and long pauses cut out.
4. Web polls `getVideo` and shows clips with download links.

Without `DEEPGRAM_API_KEY` and `ANTHROPIC_API_KEY` the worker falls back to evenly spaced clips with a centre crop and no captions, so the flow still works end to end in development.

### Image ads

A business (or an agency's client) fills in a **business profile** once: what it sells, who to, offers, tone, call to action, colours and logo. The **Image ads** page turns it into a batch of ready-to-post ads:

1. Web calls `generateAds` with how many ideas, which sizes (square 1:1, portrait 4:5, story 9:16) and an optional focus. The API makes one `ad` row per idea per size and queues `generate-ads`.
2. Worker (`apps/worker/src/ads`): Claude writes one concept per idea (headline, supporting line, button text, post caption, picture prompt); OpenAI's image API makes a text-free picture (one per idea and shape); `compose.ts` lays the copy, button and logo over it with sharp, so text is always spelled right and on-brand.
3. Web polls `listAds` and shows the ads with download and copy-caption buttons.

Without `OPENAI_API_KEY` the ads use a plain gradient in the business colours; without `ANTHROPIC_API_KEY` the copy comes from simple templates. The profile is also passed to clip selection so short titles and captions match the brand. Each image counts against `PLAN_LIMITS.<plan>.adsPerMonth`. Rough cost per ad image: about $0.05 (gpt-image-2, medium quality) plus a cent or two of Claude per batch.

### How the AI steps work

| Step | File | What it does |
| --- | --- | --- |
| Transcribe | `apps/worker/src/pipeline/transcribe.ts` | ffmpeg extracts mono 16 kHz audio, Deepgram `nova-3` returns words with timestamps, split into sentence segments |
| Pick clips | `apps/worker/src/pipeline/selectClips.ts` | Claude reads the numbered transcript and answers in segment numbers, so cuts land on sentence boundaries. Shorts are 12-90s and don't overlap. Long edits keep chosen sections, then pauses over 1.2s are cut (`clip.edit_segments`) |
| Reframe | `apps/worker/src/pipeline/reframe.ts` | Up to 36 frames go to Claude as one contact sheet; it says where the speaker is. That becomes a few steady crop positions with hard cuts between them (`clip.reframe`, reused on re-render). No person on screen: the full frame over a blurred background |
| Captions | `apps/worker/src/pipeline/captions.ts` | ASS subtitles from the word timestamps. `bold` (default): 2-3 words, uppercase, spoken word highlighted. Also `clean` and `minimal`. Respects `captionStyle` colours, font and position |
| Render | `apps/worker/src/ffmpeg.ts` | One ffmpeg filter graph: trim + concat, crop or blur-fit, scale, burn captions |

Captions use the **Inter** font when installed (`apt install fonts-inter`), otherwise the system sans-serif. The worker image needs ffmpeg built with libass (the Debian/Ubuntu package is).

Rough AI cost per hour of source, at list prices when this was written (check current pricing): Deepgram about $0.25-0.30, Claude about $0.20-0.30 for clip picking plus about $0.01 per short for reframing.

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
| Forgot / change password | Working. Reset emails need `RESEND_API_KEY` + `EMAIL_FROM`; on localhost without them the link is printed in the API console |
| Upload to storage, processing queue | Working |
| Render shorts (9:16) and long edits, thumbnails, downloads | Working |
| Transcription (Deepgram) | Working, needs `DEEPGRAM_API_KEY` |
| AI clip selection, long-form edits (Claude) | Working, needs `ANTHROPIC_API_KEY` |
| Burned-in captions, speaker-tracked reframe | Working |
| YouTube / TikTok / Instagram posting | Built (OAuth connect, scheduling, publish worker). Needs developer apps and platform reviews: [docs/integrations-setup.md](docs/integrations-setup.md) |
| Stripe billing | Built (Checkout, Billing Portal, webhook). Needs Stripe products and webhook: same doc |
| Business profile + AI image ads (square, portrait, story) | Built. Pictures need `OPENAI_API_KEY`; posting image ads to socials not built yet (download for now) |
| Agency features (clients + brand kits, team seats and roles, client approval links, white-label + custom domain, bulk upload, plan limits) | Built. Custom domains need TLS hosting set up at deploy time |
