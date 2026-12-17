"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import type { ResponseOf } from "@c4y/shared";
import { api } from "@/lib/api";

type Detail = ResponseOf<"getVideo">;

export default function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () =>
      api
        .getVideo({ params: { id } })
        .then((d) => !stop && setData(d))
        .catch((e: Error) => setError(e.message));
    void load();
    const t = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  async function download(clipId: string) {
    const { url } = await api.getClipDownload({ params: { id: clipId } });
    window.location.href = url;
  }

  if (error) return <p className="p-10 text-red-400">{error}</p>;
  if (!data) return <p className="p-10 text-zinc-500">Loading…</p>;

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <Link href="/dashboard" className="text-sm text-zinc-400">← All videos</Link>
      <h1 className="mt-2 text-2xl font-semibold">{data.video.title}</h1>
      <p className="mb-8 text-zinc-400">
        Status: {data.video.status.replace("_", " ")}
        {data.video.error && <span className="text-red-400"> · {data.video.error}</span>}
      </p>

      {(["long", "short"] as const).map((kind) => {
        const clips = data.clips.filter((c) => c.kind === kind);
        if (!clips.length) return null;
        return (
          <section key={kind} className="mb-10">
            <h2 className="mb-3 text-lg font-medium">{kind === "long" ? "YouTube edits" : "Shorts"}</h2>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {clips.map((c) => (
                <div key={c.id} className="rounded-xl border border-zinc-800 p-3">
                  {c.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.thumbnailUrl} alt="" className="mb-2 w-full rounded-lg" />
                  ) : (
                    <div className="mb-2 aspect-[9/16] w-full rounded-lg bg-zinc-900" />
                  )}
                  <p className="font-medium">{c.title}</p>
                  <p className="text-sm text-zinc-500">
                    {fmt(c.startSec)} to {fmt(c.endSec)} · {c.status}
                  </p>
                  {c.status === "ready" && (
                    <button onClick={() => download(c.id)} className="mt-2 text-sm underline">
                      Download
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
