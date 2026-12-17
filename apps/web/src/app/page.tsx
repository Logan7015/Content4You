import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-5xl font-bold tracking-tight">One video in. A week of content out.</h1>
      <p className="text-lg text-zinc-400">
        Upload a long video and get YouTube-ready edits plus captioned shorts for TikTok, Instagram and YouTube
        Shorts, posted on schedule.
      </p>
      <div className="flex gap-3">
        <Link href="/signup" className="rounded-lg bg-white px-5 py-2.5 font-medium text-black">
          Get started
        </Link>
        <Link href="/login" className="rounded-lg border border-zinc-700 px-5 py-2.5 font-medium">
          Sign in
        </Link>
      </div>
    </main>
  );
}
