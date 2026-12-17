/** fetch helpers for the platform APIs, with errors that say whether a retry can help. */

/**
 * `retryable: false` means retrying will not help (bad token, rejected video):
 * the job fails at once and the post shows the message.
 */
export class PublishError extends Error {
  constructor(
    message: string,
    public retryable = true,
    public status?: number,
  ) {
    super(message);
  }
}

export async function fetchJson<T = Record<string, any>>(url: string, init?: RequestInit, label?: string): Promise<T> {
  const res = await fetch(url, init);
  return parseJson<T>(res, label ?? new URL(url).host);
}

export async function parseJson<T>(res: Response, label: string): Promise<T> {
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  if (!res.ok) throw httpError(res.status, `${label}: ${errorMessage(body)}`);
  return body as T;
}

/** 401/403 and most 4xx will not fix themselves; 408, 429 and 5xx might. */
export function httpError(status: number, message: string) {
  const retryable = status === 408 || status === 429 || status >= 500;
  return new PublishError(message, retryable, status);
}

export function form(values: Record<string, string | undefined>): RequestInit {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v !== undefined) p.set(k, v);
  return { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: p };
}

export function errorMessage(body: unknown): string {
  if (!body || typeof body !== "object") return String(body);
  const b = body as Record<string, any>;
  if (typeof b.error === "string") return b.error_description ? `${b.error}: ${b.error_description}` : b.error;
  if (b.error?.message) return String(b.error.message);
  if (typeof b.message === "string") return b.message;
  return JSON.stringify(body).slice(0, 300);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
