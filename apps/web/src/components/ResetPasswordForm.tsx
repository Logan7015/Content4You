"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, ButtonLink, Field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm() {
  const router = useRouter();
  // The emailed link carries the token in the #fragment. undefined = not read yet, null = missing or used up.
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setToken(new URLSearchParams(window.location.hash.slice(1)).get("token")), []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const form = new FormData(e.currentTarget);
    const newPassword = String(form.get("newPassword"));
    if (newPassword !== form.get("confirmPassword")) return setError("The two passwords don't match.");
    setPending(true);
    setError(null);
    try {
      const { error } = await authClient.resetPassword({ newPassword, token });
      if (!error) return router.replace("/login?reset=1");
      if (error.code === "INVALID_TOKEN") setToken(null);
      else setError(error.message ?? "Something went wrong. Please try again.");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    }
    setPending(false);
  }

  if (token === undefined) return <AuthLayout>{null}</AuthLayout>;
  if (token === null)
    return (
      <AuthLayout>
        <h1 className="text-2xl font-semibold tracking-tight">This link doesn&apos;t work any more</h1>
        <p className="mt-2 text-sm text-zinc-400">Reset links work once and expire after 60 minutes. Ask for a new one to carry on.</p>
        <ButtonLink href="/forgot-password" size="lg" className="mt-6 w-full">
          Send a new link
        </ButtonLink>
      </AuthLayout>
    );
  return (
    <AuthLayout>
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-1 text-sm text-zinc-400">You&apos;ll be signed out on all your devices.</p>
      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4">
        <Field label="New password" hint="At least 8 characters.">
          <PasswordInput name="newPassword" autoComplete="new-password" />
        </Field>
        <Field label="Repeat new password">
          <PasswordInput name="confirmPassword" autoComplete="new-password" />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" loading={pending} className="mt-2">
          Save new password
        </Button>
      </form>
    </AuthLayout>
  );
}
