import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { PLAN_LIMITS, PLAN_PRICES } from "@c4y/shared";
import { PlanCards } from "@/components/PlanCards";
import { PlatformIcon } from "@/components/PlatformIcon";
import { AdsVisual, ClipsVisual, PostingVisual } from "@/components/landing/CapabilityVisuals";
import { IconBadgeCheck, IconCalendar, IconCaptions, IconCheck, IconPalette, IconScissors, IconSparkles, IconStore, IconVideo } from "@/components/icons";
import { buttonClass } from "@/components/styles";
import { PLATFORM_META } from "@/lib/platforms";

/** Where Enterprise enquiries go. Set NEXT_PUBLIC_SALES_EMAIL once there is a sales inbox. */
const SALES_EMAIL = process.env.NEXT_PUBLIC_SALES_EMAIL;

export const metadata: Metadata = {
  title: "Content4You | Ads, done for you.",
  description:
    "Image ads written and designed for your business, long videos cut into captioned clips, and auto-posting to YouTube, Instagram and TikTok.",
};

const CAPABILITIES = [
  {
    visual: AdsVisual,
    title: "Ad creation",
    body: "Tell us what you sell. We write the ad and design the image, with your logo and colours on it.",
    points: ["Headline, picture and button included", "Sized for feeds and stories"],
    cta: "Get your ads now",
  },
  {
    visual: ClipsVisual,
    title: "Clipping",
    body: "Upload one long video. We find the best moments and cut them into captioned vertical clips.",
    points: ["Word-by-word animated captions", "Longer YouTube edits from the same video"],
    cta: "Get your clips now",
  },
  {
    visual: PostingVisual,
    title: "Auto-posting",
    body: "Connect your channels once and pick the times. Your videos go out on schedule without you.",
    points: ["YouTube, Instagram and TikTok", "Facebook coming soon"],
    cta: "Start auto-posting",
  },
];

const STEPS = [
  { icon: IconStore, title: "Tell us about your business", body: "What you sell, who buys it and how you like to sound. Got a long video? Upload that too." },
  { icon: IconSparkles, title: "We make your content", body: "Image ads written for your business, plus short clips and long edits cut from your video." },
  { icon: IconCalendar, title: "Approve and post", body: "Download your ads ready to run. Check your clips, change anything you like, and schedule them to your channels." },
];

const FEATURES = [
  { icon: IconPalette, title: "On-brand every time", body: "Save your logo, colours and tone once. They carry through to your ads." },
  { icon: IconSparkles, title: "AI moment finder", body: "Every clip gets a score, so the strongest moments come first." },
  { icon: IconCaptions, title: "Captions that pop", body: "Animated captions in your style. Lots of people scroll with the sound off." },
  { icon: IconVideo, title: "Vertical reframing", body: "Horizontal footage is reframed to 9:16 for TikTok, Reels and Shorts." },
  { icon: IconScissors, title: "Long-form edits too", body: "One or two tighter YouTube cuts from the same upload." },
  { icon: IconBadgeCheck, title: "Client approvals", body: "Running content for clients? They can sign off clips before anything posts, on Pro and up." },
];

const FAQ = [
  {
    q: "What do I need to get my first ads?",
    a: "Just a short description of your business. Add your logo, colours and current offers for a closer match. You don't need a video or a designer.",
  },
  {
    q: "What kind of videos work best for clips?",
    a: "Anything with people talking: podcasts, webinars, interviews, livestreams, talks and tutorials. 20 minutes or longer gives the AI the most to choose from.",
  },
  {
    q: "Do I need editing experience?",
    a: "No. Clips come out ready to post. If you want to change one, you can drag to trim it and pick a caption style. That's it.",
  },
  {
    q: "Which platforms can you post to?",
    a: "Videos post automatically to YouTube (long videos and Shorts), TikTok and Instagram Reels. Facebook is coming soon. Image ads and clips can also be downloaded, so you can use them anywhere.",
  },
  { q: "Can I cancel any time?", a: "Yes. Plans are monthly and you can cancel from your billing settings whenever you like." },
  {
    q: "Who owns the videos?",
    a: "You do. We only use your uploads to make your clips, and you can delete a video and all its clips at any time.",
  },
];

export default function Home() {
  return (
    <div className="relative overflow-x-clip">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-[900px]" />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="hidden items-center gap-8 text-sm text-zinc-400 md:flex">
          <a href="#capabilities" className="hover:text-white">What you get</a>
          <a href="#how" className="hover:text-white">How it works</a>
          <a href="#pricing" className="hover:text-white">Pricing</a>
          <a href="#faq" className="hover:text-white">FAQ</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className={buttonClass("ghost", "sm")}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonClass("primary", "sm")}>
            Get started
          </Link>
        </div>
      </header>

      <main className="relative">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-16 text-center sm:pt-24">
          <h1 className="mx-auto max-w-4xl text-balance text-5xl font-bold tracking-tight sm:text-7xl lg:text-8xl">
            Ads, <span className="text-gradient">done for you.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-zinc-300">
            Tell us about your business and get ready-to-run ads, captioned video clips and a posting schedule that runs itself.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonClass("primary", "lg")}>
              Get yours now
            </Link>
            <a href="#pricing" className={buttonClass("secondary", "lg")}>
              See plans
            </a>
          </div>
          <p className="mt-4 text-sm text-zinc-400">
            Start free with {PLAN_LIMITS.free.adsPerMonth} ad images and {PLAN_LIMITS.free.minutesPerMonth} minutes of video a month. No card needed.
          </p>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="mx-auto max-w-6xl scroll-mt-10 px-6 pb-24">
          <h2 className="sr-only">What you get</h2>
          <div className="grid gap-6 lg:grid-cols-3">
            {CAPABILITIES.map(({ visual: Visual, title, body, points, cta }) => (
              <div key={title} className="flex flex-col rounded-2xl border border-ink-700 bg-ink-900 p-4">
                <Visual />
                <div className="flex flex-1 flex-col px-2 pb-2 pt-6">
                  <h3 className="text-xl font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">{body}</p>
                  <ul className="mb-6 mt-4 flex flex-col gap-2 text-sm text-zinc-300">
                    {points.map((p) => (
                      <li key={p} className="flex gap-2">
                        <IconCheck className="mt-0.5 size-4 shrink-0 text-brand-400" />
                        {p}
                      </li>
                    ))}
                  </ul>
                  <Link href="/signup" className={buttonClass("secondary", "md", "mt-auto w-full")}>
                    {cta}
                  </Link>
                </div>
              </div>
            ))}
          </div>
          <PlatformRow />
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-10 border-t border-ink-800 bg-ink-900/40 py-24">
          <div className="mx-auto max-w-6xl px-6">
            <SectionTitle eyebrow="How it works" title="From your business to your feed in three steps" />
            <ol className="mt-14 grid gap-6 md:grid-cols-3">
              {STEPS.map(({ icon: Icon, title, body }, i) => (
                <li key={title} className="relative rounded-2xl border border-ink-700 bg-ink-900 p-6">
                  <span className="absolute right-6 top-6 text-5xl font-bold text-ink-700">{i + 1}</span>
                  <span className="flex size-11 items-center justify-center rounded-xl bg-brand-500/15 text-brand-300">
                    <Icon />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">{body}</p>
                </li>
              ))}
            </ol>
            <CtaRow text="Your first ads are a few details away." cta="Get started now" />
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-10 py-24">
          <div className="mx-auto max-w-6xl px-6">
            <SectionTitle eyebrow="Features" title="Everything a content team does, done for you" />
            <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-ink-700 bg-ink-700 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div key={title} className="bg-ink-950 p-7">
                  <Icon className="size-6 text-brand-400" />
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{body}</p>
                </div>
              ))}
            </div>
            <CtaRow text={`Plans start at $${PLAN_PRICES.starter.monthly} a month.`} cta="Get yours now" />
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-10 border-t border-ink-800 bg-ink-900/40 py-24">
          <div className="mx-auto max-w-6xl px-6">
            <SectionTitle eyebrow="Pricing" title="Simple plans. Cancel any time." subtitle="Try it free first. No card needed." />
            <div className="mt-14">
              <PlanCards
                action={(p) => (
                  <Link href={`/signup?plan=${p.plan}`} className={buttonClass(p.highlighted ? "primary" : "secondary", "md", "w-full")}>
                    Start with {p.name}
                  </Link>
                )}
              />
              <p className="mt-8 text-center text-sm text-zinc-400">
                Managing more than {PLAN_LIMITS.agency_pro.includedClients} clients or need custom terms?{" "}
                <span className="font-medium text-zinc-200">Enterprise plans are quoted to fit.</span>{" "}
                {SALES_EMAIL && (
                  <a href={`mailto:${SALES_EMAIL}`} className="text-brand-300 hover:underline">
                    Talk to us
                  </a>
                )}
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-10 py-24">
          <div className="mx-auto max-w-3xl px-6">
            <SectionTitle eyebrow="FAQ" title="Questions, answered" />
            <div className="mt-12 divide-y divide-ink-700 rounded-2xl border border-ink-700">
              {FAQ.map(({ q, a }) => (
                <details key={q} className="group px-6 py-5 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                    {q}
                    <span className="text-zinc-500 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-400">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="px-6 pb-24">
          <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-brand-500/30 bg-gradient-to-br from-brand-600/30 via-ink-900 to-accent-400/15 px-8 py-16 text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Your next ad could be ready today.</h2>
            <p className="mx-auto mt-4 max-w-xl text-zinc-300">Tell us about your business and we will make the first ones for you.</p>
            <Link href="/signup" className={buttonClass("primary", "lg", "mt-8")}>
              Get yours now
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink-800 py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-sm text-zinc-500">
          <Logo />
          <p>© {new Date().getFullYear()} Content4You</p>
        </div>
      </footer>
    </div>
  );
}

function SectionTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-400">{eyebrow}</p>
      <h2 className="mt-3 text-balance text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-4 text-zinc-400">{subtitle}</p>}
    </div>
  );
}

/** Upsell line and button between sections. */
function CtaRow({ text, cta }: { text: string; cta: string }) {
  return (
    <div className="mt-12 flex flex-col items-center justify-center gap-4 text-center sm:flex-row sm:gap-6">
      <p className="text-lg font-medium text-zinc-200">{text}</p>
      <Link href="/signup" className={buttonClass("primary", "lg")}>
        {cta}
      </Link>
    </div>
  );
}

/** Facebook is not a supported Platform yet, so it is listed here by hand as coming soon. */
function PlatformRow() {
  return (
    <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-zinc-300">
      <span className="text-zinc-400">Auto-posts videos to</span>
      {(["youtube", "instagram", "tiktok"] as const).map((p) => (
        <span key={p} className="flex items-center gap-2">
          <PlatformIcon platform={p} /> {PLATFORM_META[p].name}
        </span>
      ))}
      <span className="flex items-center gap-2 text-zinc-400">
        <span className="inline-flex size-6 items-center justify-center rounded-md bg-[#1877f2] text-[10px] font-bold text-white">FB</span>
        Facebook (coming soon)
      </span>
    </div>
  );
}
