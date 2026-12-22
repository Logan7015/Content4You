"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Alert, Button, Field, inputClass } from "@/components/ui";
import { requestReset } from "@/lib/passwordReset";

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setPending(true);
    setError(null);
    const problem = await requestReset(email);
    setPending(false);
    if (problem) setError(problem);
    else setSentTo(email);
  }

  return (
    <AuthLayout>
      {sentTo ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
          {/* Same message whether or not the account exists, so this page can't be used to find out who has one. */}
          <p className="mt-2 text-sm text-zinc-400">
            If <span className="font-medium text-zinc-200">{sentTo}</span> has an account, we&apos;ve sent a link to choose a new
            password. It works for 60 minutes. Can&apos;t see it? Check your spam folder.
          </p>
          <Button variant="secondary" className="mt-6 w-full" onClick={() => setSentTo(null)}>
            Try another email
          </Button>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
          <p className="mt-1 text-sm text-zinc-400">Enter your email and we&apos;ll send you a link to choose a new one.</p>
          <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4">
            <Field label="Email">
              <input name="email" type="email" autoComplete="email" required className={inputClass} placeholder="you@business.com" />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" loading={pending} className="mt-2">
              Send reset link
            </Button>
          </form>
        </>
      )}
      <p className="mt-6 text-center text-sm text-zinc-400">
        <Link href="/login" className="font-medium text-brand-300 hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
