"use client";
import { useState } from "react";
import type { Video } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { IconSparkles } from "@/components/icons";
import { Alert, Button, Card } from "@/components/ui";
import { ShortLengthSlider, useShortClipLength } from "./ShortLengthSlider";

/**
 * Re-cuts a processed video's shorts at a new length. Long edits stay, and
 * so do shorts that are scheduled or posted.
 */
export function RegenerateShorts({ video, onStarted }: { video: Video; onStarted: (video: Video) => void }) {
  const [open, setOpen] = useState(false);
  const [sec, setSec] = useShortClipLength();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { video: updated } = await api.regenerateShorts({ params: { id: video.id }, body: { shortClipSec: sec } });
      setOpen(false);
      onStarted(updated);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-6">
      {video.error?.startsWith("Regenerating shorts failed") && <Alert>{video.error}</Alert>}
      {!open ? (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <IconSparkles className="size-4" /> Regenerate shorts at a new length
        </Button>
      ) : (
        <Card className="flex flex-col gap-3 p-4">
          <ShortLengthSlider value={sec} onChange={setSec} />
          <p className="text-xs text-zinc-500">
            This replaces the current shorts with new picks. Your YouTube edits stay, and so do shorts you&apos;ve scheduled or posted.
            Trims and caption edits on the replaced shorts are lost.
          </p>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={start} loading={busy}>
              Regenerate shorts
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
