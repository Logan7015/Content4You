import { ApiError } from "@c4y/shared";

/** Friendly message for any thrown value. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 501) return "This isn't switched on yet. It's coming soon.";
    if (e.status === 401) return "Your session expired. Please sign in again.";
    return e.message;
  }
  if (e instanceof Error) return e.message;
  return "Something went wrong. Please try again.";
}

export function isNotImplemented(e: unknown): boolean {
  return e instanceof ApiError && e.status === 501;
}
