"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signIn, signUp } from "@/lib/auth-client";
import { AuthLayout } from "@/components/AuthLayout";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, Button, Field, inputClass } from "@/components/ui";

/** Where to go after signing in: a safe same-site `next` param, the plan picker for new accounts, else the dashboard. */
function destination(mode: "login" | "signup"): string {
  const q = new URLSearchParams(window.location.search);
  const next = q.get("next");
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  // New accounts have no plan yet, so start them on the plan picker.
  if (mode === "signup") return "/settings#billing";
  return "/dashboard";
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Keep ?next= and ?email= (e.g. from an invite link) when switching between sign in and sign up.
  const [search, setSearch] = useState("");
  useEffect(() => setSearch(window.location.search), []);
  const passwordReset = new URLSearchParams(search).has("reset");
  const prefillEmail = new URLSearchParams(search).get("email") ?? undefined;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    try {
      const res =
        mode === "signup"
          ? await signUp.email({ email, password, name: String(form.get("name")).trim() })
          : await signIn.email({ email, password });
      if (res.error) {
        setError(res.error.message ?? "Something went wrong. Please try again.");
        setPending(false);
        return;
      }
      router.push(destination(mode));
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
      setPending(false);
    }
  }

  const signup = mode === "signup";
  return (
    <AuthLayout>
      <h1 className="text-2xl font-semibold tracking-tight">{signup ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-1 text-sm text-zinc-400">
        {signup ? "Next you'll pick a plan. Cancel any time." : "Sign in to your workspace."}
      </p>

      {!signup && passwordReset && (
        <div className="mt-6 -mb-4">
          <Alert tone="info">Your password was changed. Sign in with the new one.</Alert>
        </div>
      )}

      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4">
        {signup && (
          <Field label="Business name">
            <input name="name" autoComplete="organization" required className={inputClass} placeholder="Acme Coffee" />
          </Field>
        )}
        <Field label="Email">
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            className={inputClass}
            placeholder="you@business.com"
            defaultValue={prefillEmail}
            key={prefillEmail}
          />
        </Field>
        <Field label="Password" hint={signup ? "At least 8 characters." : undefined}>
          <PasswordInput name="password" autoComplete={signup ? "new-password" : "current-password"} />
        </Field>
        {!signup && (
          <Link href="/forgot-password" className="-mt-2 self-end text-sm font-medium text-brand-300 hover:underline">
            Forgot password?
          </Link>
        )}
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" loading={pending} className="mt-2">
          {signup ? "Create account" : "Sign in"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-zinc-400">
        {signup ? (
          <>
            Already have an account?{" "}
            <Link href={`/login${search}`} className="font-medium text-brand-300 hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New here?{" "}
            <Link href={`/signup${search}`} className="font-medium text-brand-300 hover:underline">
              Create an account
            </Link>
          </>
        )}
      </p>
    </AuthLayout>
  );
}
