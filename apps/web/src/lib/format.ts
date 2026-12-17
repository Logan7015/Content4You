import type { ApprovalStatus, PostStatus, VideoStatus } from "@c4y/shared";

/** 75 -> "1:15", 3725 -> "1:02:05" */
export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Duration with tenths, for trimming: 75.25 -> "1:15.2" */
export function formatTimecode(totalSec: number): string {
  const t = Math.max(0, totalSec);
  const whole = Math.floor(t);
  const tenths = Math.floor((t - whole) * 10 + 1e-6);
  return `${formatDuration(whole)}.${tenths}`;
}

/** Parses "1:15", "1:15.5", "75" or "1:02:05" into seconds. Returns null if invalid. */
export function parseTimecode(input: string): number | null {
  const parts = input.trim().split(":");
  if (parts.length === 0 || parts.length > 3 || parts.some((p) => p === "" || !/^\d+(\.\d+)?$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.slice(0, -1).some((n) => !Number.isInteger(n))) return null;
  if (nums.length > 1 && nums.slice(1).some((n) => n >= 60)) return null;
  return nums.reduce((acc, n) => acc * 60 + n, 0);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** Seconds left as "about 3 min" / "12 sec". */
export function formatEta(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "";
  if (sec < 60) return `${Math.max(1, Math.round(sec))} sec left`;
  if (sec < 3600) return `about ${Math.round(sec / 60)} min left`;
  return `about ${(sec / 3600).toFixed(1)} hr left`;
}

export function formatRelative(iso: string, now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const VIDEO_STATUS_LABEL: Record<VideoStatus, string> = {
  awaiting_upload: "Uploading",
  uploaded: "Queued",
  transcribing: "Transcribing",
  selecting_clips: "Finding best moments",
  rendering: "Rendering clips",
  ready: "Ready",
  failed: "Failed",
};

/** Ordered processing steps shown in the progress tracker. */
export const PIPELINE_STEPS: { status: VideoStatus; label: string }[] = [
  { status: "uploaded", label: "Uploaded" },
  { status: "transcribing", label: "Transcribe" },
  { status: "selecting_clips", label: "Pick moments" },
  { status: "rendering", label: "Render" },
  { status: "ready", label: "Ready" },
];

/** Index of the step a video is on (0-based), for a progress tracker. */
export function pipelineStepIndex(status: VideoStatus): number {
  if (status === "awaiting_upload") return -1;
  if (status === "failed") return -1;
  return PIPELINE_STEPS.findIndex((s) => s.status === status);
}

export function isProcessing(status: VideoStatus): boolean {
  return status !== "ready" && status !== "failed";
}

export const POST_STATUS_LABEL: Record<PostStatus, string> = {
  scheduled: "Scheduled",
  publishing: "Publishing",
  published: "Published",
  failed: "Failed",
  cancelled: "Cancelled",
  awaiting_approval: "Waiting for approval",
};

export const APPROVAL_LABEL: Record<ApprovalStatus, string> = {
  not_requested: "Not sent for approval",
  pending: "Waiting for client",
  approved: "Approved",
  changes_requested: "Changes requested",
};

export const APPROVAL_TONE: Record<ApprovalStatus, "neutral" | "warning" | "success" | "danger"> = {
  not_requested: "neutral",
  pending: "warning",
  approved: "success",
  changes_requested: "danger",
};
