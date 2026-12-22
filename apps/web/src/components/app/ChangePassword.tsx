"use client";
import { useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, Card, Field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { requestReset } from "@/lib/passwordReset";

/** Settings > Profile: change the password, or get an email link if it's forgotten or was never set (Google sign-in). */
export function ChangePassword({ email }: { email: string }) {
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "email" | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const newPassword = String(form.get("newPassword"));
    setInfo(null);
    if (newPassword !== form.get("confirmPassword")) return setError("The two new passwords don't match.");
    setBusy("save");
    setError(null);
    try {
      const { error } = await authClient.changePassword({
        currentPassword: String(form.get("currentPassword")),
        newPassword,
        revokeOtherSessions: true,
      });
      if (!error) {
        formEl.reset();
        setInfo("Your password was changed. Other devices have been signed out.");
      } else if (error.code === "INVALID_PASSWORD") setError("Your current password isn't right.");
      else if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND")
        setError("You sign in with Google, so there's no password yet. Use the email link below to set one.");
      else setError(error.message ?? "Something went wrong. Please try again.");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    }
    setBusy(null);
  }

  async function sendLink() {
    setBusy("email");
    setInfo(null);
    const problem = await requestReset(email);
    setError(problem);
    if (!problem) setInfo(`We've sent a link to ${email} to choose a new password.`);
    setBusy(null);
  }

  return (
    <Card className="mt-4 p-5">
      <h3 className="font-medium">Change password</h3>
      <form onSubmit={onSubmit} className="mt-4 flex max-w-sm flex-col gap-4">
        <Field label="Current password">
          <PasswordInput name="currentPassword" autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <PasswordInput name="newPassword" autoComplete="new-password" />
        </Field>
        <Field label="Repeat new password">
          <PasswordInput name="confirmPassword" autoComplete="new-password" />
        </Field>
        <div>
          {error && <Alert>{error}</Alert>}
          {info && <Alert tone="info">{info}</Alert>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={busy === "save"} disabled={busy !== null}>
              Change password
            </Button>
            <Button type="button" variant="ghost" onClick={sendLink} loading={busy === "email"} disabled={busy !== null}>
              Forgot it? Email me a link
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
