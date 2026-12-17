"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Video } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { signOut } from "@/lib/auth-client";
import { uploadVideo } from "@/lib/upload";

export default function Dashboard() {
  const router = useRouter();
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setVideos((await api.listVideos()).videos);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError((e as Error).message);
    }
  }, [router]);

  useEffect(() => {
    void load();
    const t = setInterval(load, 5000); // TODO(frontend): replace polling with SSE or websockets
    return () => clearInterval(t);
  }, [load]);

  async function onFile(file: File) {
    setError(null);
    setProgress(0);
    try {
      await uploadVideo(file, setProgress);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Your videos</h1>
        <button onClick={() => signOut().then(() => router.push("/"))} className="text-sm text-zinc-400">
          Sign out
        </button>
      </header>

      <label className="mb-8 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-zinc-700 p-10 text-center hover:border-zinc-500">
        <span className="font-medium">{progress === null ? "Upload a long video" : `Uploading… ${Math.round(progress * 100)}%`}</span>
        <span className="text-sm text-zinc-500">MP4 or MOV, up to 5 GB</span>
        <input
          type="file"
          accept="video/*"
          className="hidden"
          disabled={progress !== null}
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
      </label>

      {error && <p className="mb-4 text-red-400">{error}</p>}
      {videos === null ? (
        <p className="text-zinc-500">Loading…</p>
      ) : videos.length === 0 ? (
        <p className="text-zinc-500">No videos yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {videos.map((v) => (
            <li key={v.id}>
              <Link href={`/videos/${v.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-zinc-900">
                <span>{v.title}</span>
                <span className="text-sm text-zinc-400">{v.status.replace("_", " ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
