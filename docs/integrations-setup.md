# Setting up social posting and billing

The code for YouTube, TikTok and Instagram posting and Stripe billing is in place. Each one needs a developer account and keys that only the business owner can create, and three of them need a review by the platform before real customers can use them. Until a feature's keys are set, its endpoints answer `503 not_configured` and the rest of the app keeps working.

Start the platform reviews early. They are the slowest part of launching (days to several weeks each), and they need a live https site with a privacy policy and terms of service.

## Before any of this

- **A public https domain** (for example `app.content4you.com`) with the web app deployed. TikTok and Instagram refuse `http://localhost` redirect URLs. For local testing, run `ngrok http 3000` and set `OAUTH_REDIRECT_BASE_URL` to the ngrok URL.
- **Privacy policy and terms of service pages** on that domain. Every platform asks for both URLs.
- **`TOKEN_ENCRYPTION_KEY`**: run `openssl rand -base64 32` once and put the result in the env for both the API and the worker. Never change it after accounts are connected (existing tokens could no longer be read).
- **Redirect URLs** to register in each console, exactly:
  - `https://<your-domain>/api/social-accounts/callback/youtube`
  - `https://<your-domain>/api/social-accounts/callback/tiktok`
  - `https://<your-domain>/api/social-accounts/callback/instagram`

## YouTube (Google Cloud)

1. Create a project at [console.cloud.google.com](https://console.cloud.google.com).
2. **APIs & Services > Library**: enable **YouTube Data API v3**.
3. **Google Auth Platform** (OAuth consent screen): user type External, add app name, logo, support email, home page, privacy policy and terms URLs, and your domain. Add scopes `youtube.upload` and `youtube.readonly`.
4. **Clients > Create client > Web application**: add the YouTube redirect URL above. Copy the client id and secret into `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET`.
5. While the app is in **Testing**, add your own Google accounts as test users. Refresh tokens for test-mode apps expire after 7 days.
6. **Reviews (both needed to sell):**
   - **OAuth app verification** (Publish app > Prepare for verification). Google checks your domain, privacy policy and a demo video of the connect flow. Needed because `youtube.upload` is a sensitive scope.
   - **YouTube API Services audit** ([form](https://support.google.com/youtube/contact/yt_api_form)). Google's policy is that videos uploaded through an unaudited API project are locked to **private**. The audit also lets you ask for more quota.
7. **Quota:** by default a project can call `videos.insert` (one upload) **100 times per day** across all customers ([quota costs](https://developers.google.com/youtube/v3/determine_quota_cost)). Ask for more in the audit form before you have many customers. When the limit is hit, posts retry automatically later.

## TikTok

1. Register at [developers.tiktok.com](https://developers.tiktok.com) and create an organisation and an app.
2. Add products **Login Kit** and **Content Posting API**, and turn on **Direct Post** in the Content Posting API settings.
3. Scopes: `user.info.basic` and `video.publish`.
4. Login Kit > Web: add the TikTok redirect URL above.
5. Copy the client key and secret into `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET`.
6. **Reviews (both needed to sell):**
   - **App review** to take the app live: TikTok wants a demo video showing the whole flow on your real domain.
   - **Content Posting API audit**. Until it passes, TikTok only allows posting to **private accounts**, and every post is visible only to its creator (`SELF_ONLY`). The code picks public posting automatically once TikTok offers it.
7. TikTok's content sharing guidelines for Direct Post require the posting screen to show the creator's TikTok name and let them choose who can see the post and whether comments, duets and stitches are allowed. The audit checks this, so the frontend's TikTok posting screen needs those controls (see "Frontend follow-ups" below).

## Instagram (Meta)

Customers need an Instagram **professional account** (Business or Creator, free to switch in the Instagram app). Personal accounts cannot be posted to through the API.

1. At [developers.facebook.com](https://developers.facebook.com/apps) create an app of type **Business**.
2. Add the **Instagram** product and choose **API setup with Instagram login**.
3. Under **Set up Instagram business login**, add the Instagram redirect URL above.
4. Copy the **Instagram app ID** and **Instagram app secret** shown there (not the Facebook app id) into `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET`.
5. While in development mode, add your own Instagram account under **Roles > Instagram testers** and accept the invite in Instagram (Settings > Website permissions > Apps and websites).
6. **Reviews (needed to sell):**
   - **Business verification** of your company in Meta Business Manager (company documents).
   - **App Review** for advanced access to `instagram_business_basic` and `instagram_business_content_publish`, with a screencast of a user connecting and publishing.
7. Limits: 100 API-published posts per account per 24 hours. Instagram downloads the video from a temporary storage link, so the storage bucket must be reachable from the internet (true for R2/S3, not for local RustFS; use a deployed environment to test Instagram).

## Stripe billing

Stripe Checkout (subscription mode) + the Stripe Billing Portal, kept in sync by a webhook. Do everything in a **sandbox** first, then repeat in live mode.

1. In the [Stripe Dashboard](https://dashboard.stripe.com), create a sandbox (or use test mode). Turn on two-factor sign-in with an authenticator app or passkey, not SMS.
2. **Setup key.** Developers > API keys: use the sandbox secret key once for the setup script. Put it in the repo-root `.env` as `STRIPE_SECRET_KEY`.
3. **Run the setup script:** `pnpm --filter @c4y/api stripe:setup`. It creates one product per plan (Starter, Pro, Agency, Agency Pro) plus "Extra client", each with a monthly USD price matching `PLAN_PRICES` in `packages/shared/src/plans.ts`, tax code "SaaS - business use" and tax-exclusive pricing. It also creates the Billing Portal configuration (plan switching, cancel at period end, card and tax ID updates, invoices). It prints the env vars to paste into `.env`. South African customers get fixed rand prices with VAT included (R615 / R1,676 / R10,581 / R21,184, extra client R1,273; `ZAR_INCL_VAT` in `apps/api/src/integrations/stripeSetup.ts`), so checkout shows a whole number; everyone else pays in USD. Run it again after changing a price in `plans.ts`: it makes a new price, moves the lookup key and archives the old one (existing subscribers stay on their old price until moved).
4. **Webhook.** Locally: `stripe listen --forward-to localhost:4000/api/billing/webhook --events <the list below>` and use the `whsec_` it prints. In production: `pnpm --filter @c4y/api stripe:setup --webhook-url https://<your-domain>/api/billing/webhook` creates the endpoint with the right events and prints its signing secret. The events (`WEBHOOK_EVENTS` in `apps/api/src/integrations/billing.ts`):
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `customer.subscription.created/updated/deleted/paused/resumed`, `invoice.paid`, `invoice.payment_failed`, `charge.dispute.created`, `charge.refunded`, `radar.early_fraud_warning.created`.
   The webhook is required: renewals, failed cards and cancellations only reach the app through it.
5. **App key (least privilege).** Developers > API keys > Create restricted key, with write access to *Customers*, *Checkout Sessions*, *Subscriptions* and *Customer portal*, and read access to *Charges*. Put that `rk_...` key in `STRIPE_SECRET_KEY` for the running app (the full-access key is only for the setup script). In production keep keys in the host's secret store, not in a committed file.
6. Optional: `STRIPE_TRIAL_DAYS=7` for a free trial (off by default; the site does not advertise one).
7. **Tax.** Checkout always collects the customer's tax ID and company name (agencies need them on invoices). Stripe Tax is off until you set `STRIPE_AUTOMATIC_TAX=true`. Before turning it on: set your origin address in Settings > Tax, add a registration for each place you must collect tax (for a South African company: VAT once you pass the registration threshold, and any foreign registrations your accountant advises), and check a test checkout shows tax. Without an active registration Stripe collects nothing and shows no error.
8. **Go live:** activate the account (business details, bank account), then repeat steps 2-5 with live keys. Disputes and early fraud warnings are logged by the API (`Stripe payment at risk`) and emailed by Stripe; nothing is refunded automatically, so check the Dashboard when one arrives.

Known limit: the Billing Portal can't switch plans on a subscription with more than one item, so an agency that is paying for extra clients changes plan through support (or by archiving clients first).

## Password reset emails (Resend)

1. Create an account at [resend.com](https://resend.com) (the free plan covers 3,000 emails a month, at most 100 a day).
2. **Domains > Add domain**: add your domain and create the DNS records Resend shows at your registrar. Emails to customers only go out once the domain is verified.
3. **API keys > Create**: "Sending access" is enough. Put it in `RESEND_API_KEY`.
4. Set `EMAIL_FROM` to an address on that domain, e.g. `Content4You <no-reply@your-domain>`, and restart the API.

Without these, a local app (`WEB_URL` on localhost) prints the reset link in the API console so the flow can be tested; anywhere else "Forgot password" says resets aren't available. Links work once, expire after 60 minutes, and a reset signs the user out everywhere. On an agency's white-label domain, the link and wording use their brand, but only for people in that agency's workspace.

## How it works

- **Connect**: `POST /api/social-accounts/connect` returns the platform's consent URL with a signed, 15-minute `state`. The platform redirects to `/api/social-accounts/callback/:platform`, which checks the state against the signed-in user, swaps the code for tokens, encrypts them (AES-256-GCM, `@c4y/db` `encryptToken`) and saves the account. The browser then lands on `/settings?connected=<platform>` or `/settings?connect_error=<message>&platform=<platform>`.
- **Schedule**: `POST /api/posts` checks the clip is rendered and belongs to the workspace (long edits only to YouTube), stores the post and queues a `publish-post` job delayed until `scheduledFor` (omit it to post now).
- **Publish** (worker, `apps/worker/src/publish`): refreshes the token if needed, uploads (YouTube resumable upload, TikTok chunked FILE_UPLOAD, Instagram Reels container from a presigned URL), waits for the platform to finish processing, and stores the post's URL. Temporary errors retry 3 times with backoff; problems a retry cannot fix (expired connection, rejected video) fail at once with a readable `error`. Progress is saved after the platform accepts an upload, so a retry does not post twice.
- **Cancel**: `DELETE /api/posts/:id` works while a post is still `scheduled`.
- **Billing**: `POST /api/billing/checkout` opens Stripe Checkout for a plan; `POST /api/billing/portal` opens the Billing Portal. The webhook re-reads the subscription from Stripe on every event and sets `workspace.plan` (paid plan while `active`, `trialing` or `past_due`; `free` otherwise, which means "no plan": the workspace can sign in, download its work and choose a plan, but not create or post; there is no free tier). Only owners and admins can manage billing.

## Frontend follow-ups

- A "Connected accounts" area: `api.listSocialAccounts()`, `api.connectSocialAccount({ body: { platform } })` then `window.location = authorizeUrl`, `api.disconnectSocialAccount(...)`. Read `connected` / `connect_error` from the `/settings` query string to show a toast.
- A "Post / schedule" dialog per clip: account picker (shorts to any platform, long edits to YouTube only), caption (max 5000 YouTube, 2200 TikTok/Instagram), date-time.
- A posts list with status, error and `publishedUrl`, and cancel for scheduled posts.
- Pricing page calling `api.createCheckoutSession({ body: { plan } })`, and a "Manage billing" button calling `api.createBillingPortalSession()`. Handle `?billing=success|cancelled` on `/settings`.
- TikTok controls required by TikTok's audit: when the posting screen opens for a TikTok account, call `api.getTikTokCreatorInfo({ params: { id } })`. Show the creator's nickname/username, a privacy picker with only `privacyLevelOptions` (no preselected value), comment/duet/stitch toggles (disabled when `commentDisabled` etc. are true), and the commercial content disclosure (`isYourBrand`, `isBrandedContent`; branded content cannot be "only me"). Send the choices as `schedulePost({ body: { ..., tiktok: { privacyLevel, allowComments, allowDuet, allowStitch, isYourBrand, isBrandedContent } } })`. Without `tiktok`, the worker posts with the most open allowed level and all interactions on, which TikTok's audit will not accept.

## Agency features

- **Plan limits** (`PLAN_LIMITS` in `packages/shared/src/plans.ts`): upload minutes per billing period, number of clients, team seats, approvals and white-label. Hitting a limit returns HTTP 402 with code `plan_limit`; the web app shows an upgrade prompt.
- **Client approval**: when a client has "require approval" on, scheduling a clip that isn't approved stores the post as `awaiting_approval` instead of queueing it. Approving the clip (in the app or on the client's review link) queues its held posts. The publish worker double-checks this.
- **Review and invite links** are HMAC-signed with `BETTER_AUTH_SECRET`; changing that secret invalidates every link.
- **Custom domains** (Agency plan): the agency adds a TXT record `_content4you.<domain>` with the value the app shows (and a CNAME to `CUSTOM_DOMAIN_CNAME_TARGET` if set), then clicks "Check DNS". Verified domains are added to Better Auth's trusted origins. Serving the app on those domains also needs hosting that issues TLS certificates for customer domains (e.g. Vercel domains API, Cloudflare for SaaS custom hostnames); that's a deployment step, not done in code yet.

## Not done yet

- Posts per month are not limited (only upload minutes).
- Disconnecting an account deletes its posts history (database cascade).
- Reschedule / edit a post is not in the contract yet.
