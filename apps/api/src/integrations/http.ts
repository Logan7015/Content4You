/** Small fetch helpers for talking to the social platforms and Stripe-free REST APIs. */

export class ProviderError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

/** fetch + JSON parse; throws ProviderError with the platform's own message on non-2xx. */
export async function fetchJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown = undefined;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  if (!res.ok) throw new ProviderError(`${new URL(url).host} ${res.status}: ${errorMessage(body)}`, res.status);
  return body as T;
}

export function form(values: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v !== undefined) p.set(k, v);
  return { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: p } as const;
}

export function errorMessage(body: unknown): string {
  if (!body || typeof body !== "object") return String(body);
  const b = body as Record<string, any>;
  if (typeof b.error === "string") return b.error_description ? `${b.error}: ${b.error_description}` : b.error;
  if (b.error?.message) return String(b.error.message);
  if (typeof b.error_message === "string") return b.error_message;
  if (typeof b.message === "string") return b.message;
  return JSON.stringify(body).slice(0, 300);
}
