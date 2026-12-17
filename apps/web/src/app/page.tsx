import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { PLAN_LIMITS } from "@c4y/shared";
import { PlanCards } from "@/components/PlanCards";
import { PlatformIcon } from "@/components/PlatformIcon";
import { HeroVisual } from "@/components/landing/HeroVisual";
import { IconCalendar, IconCaptions, IconScissors, IconSparkles, IconUpload, IconVideo } from "@/components/icons";
import { buttonClass } from "@/components/styles";

/** Where Enterprise enquiries go. Set NEXT_PUBLIC_SALES_EMAIL once there is a sales inbox. */
const SALES_EMAIL = process.env.NEXT_PUBLIC_SALES_EMAIL;

export const metadata: Metadata = {
  title: "Content4You | One video in. A week of content out.",
  description:
    "Upload one long video and get YouTube-ready edits plus captioned shorts for TikTok, Instagram Reels and YouTube Shorts, posted on schedule.",
};

const STEPS = [
  { icon: IconUpload, title: "Upload one long video", body: "A podcast, webinar, interview or talking-head video. Up to 5 GB, straight from your computer." },
  {
    icon: IconSparkles,
    title: "We find the best moments",
    body: "Your video is transcribed and scanned for hooks and strong standalone moments, then cut into long edits and vertical shorts.",
  },
  { icon: IconCalendar, title: "Review, tweak and schedule", body: "Trim any clip, restyle captions, write the post text, and pick when each one goes out." },
];

const FEATURES = [
  { icon: IconSparkles, title: "AI moment finder", body: "Every clip gets a score, so the strongest moments come first." },
  { icon: IconCaptions, title: "Captions that pop", body: "Word-by-word animated captions in your style. Lots of people scroll with the sound off." },
  { icon: IconVideo, title: "Vertical reframing", body: "Horizontal footage is reframed to 9:16 for TikTok, Reels and Shorts." },
  { icon: IconScissors, title: "Long-form edits too", body: "One or two tighter YouTube cuts from the same upload." },
  { icon: IconCalendar, title: "Auto-posting", body: "Connect your channels once. We post on schedule, so you don't have to." },
  { icon: IconUpload, title: "No software to install", body: "It all runs in your browser. Your team can share one workspace." },
];

const FAQ = [
  {
    q: "What kind of videos work best?",
    a: "Anything with people talking: podcasts, webinars, interviews, livestreams, talks and tutorials. 20 minutes or longer gives the AI the most to choose from.",
  },
  {
    q: "Do I need editing experience?",
    a: "No. Clips come out ready to post. If you want to change one, you can drag to trim it and pick a caption style. That's it.",
  },
  {
    q: "Which platforms can you post to?",
    a: "YouTube (long videos and Shorts), TikTok and Instagram Reels. You can also download any clip as an MP4 and post it anywhere.",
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
          <a href="#how" className="hover:text-white">How it works</a>
          <a href="#features" className="hover:text-white">Features</a>
          <a href="#pricing" className="hover:text-white">Pricing</a>
          <a href="#faq" className="hover:text-white">FAQ</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className={buttonClass("ghost", "sm")}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonClass("primary", "sm")}>
            Start free
          </Link>
        </div>
      </header>

      <main className="relative">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pb-24 pt-16 text-center sm:pt-24">
          <p className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-ink-600 bg-ink-900/70 px-3 py-1 text-xs text-zinc-300">
            <span className="size-1.5 rounded-full bg-emerald-400" /> Built for businesses that don&apos;t have an editor
          </p>
          <h1 className="mx-auto max-w-4xl text-5xl font-bold tracking-tight sm:text-6xl lg:text-7xl">
            One video in. <span className="text-gradient">A week of content</span> out.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-zinc-400">
            Upload a long video and get YouTube-ready edits plus captioned shorts for TikTok, Instagram and YouTube Shorts, posted on
            schedule.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonClass("primary", "lg")}>
              Turn a video into clips
            </Link>
            <a href="#how" className={buttonClass("secondary", "lg")}>
              See how it works
            </a>
          </div>
          <div className="mt-8 flex items-center justify-center gap-3 text-sm text-zinc-500">
            <span>Posts to</span>
            <PlatformIcon platform="youtube" />
            <PlatformIcon platform="tiktok" />
            <PlatformIcon platform="instagram" />
          </div>
          <HeroVisual />
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-10 border-t border-ink-800 bg-ink-900/40 py-24">
          <div className="mx-auto max-w-6xl px-6">
            <SectionTitle eyebrow="How it works" title="From upload to posted in three steps" />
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
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-10 border-t border-ink-800 bg-ink-900/40 py-24">
          <div className="mx-auto max-w-6xl px-6">
            <SectionTitle eyebrow="Pricing" title="Simple plans. Cancel any time." subtitle="Try it free with your first video. No card needed." />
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
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Stop letting your best moments sit in long videos.</h2>
            <p className="mx-auto mt-4 max-w-xl text-zinc-300">Upload your next video and have a week of posts ready in minutes.</p>
            <Link href="/signup" className={buttonClass("primary", "lg", "mt-8")}>
              Get started free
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
      <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-4 text-zinc-400">{subtitle}</p>}
    </div>
  );
}
