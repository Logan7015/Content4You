import { authClient } from "@/lib/auth-client";

/** Asks for a reset email. Returns an error message, or null when the request was accepted. */
export async function requestReset(email: string): Promise<string | null> {
  try {
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (!error) return null;
    if (error.code === "RESET_PASSWORD_DISABLED") return "Password reset emails aren't available right now. Please contact support.";
    return error.message ?? "Something went wrong. Please try again.";
  } catch {
    return "We couldn't reach the server. Check your connection and try again.";
  }
}
