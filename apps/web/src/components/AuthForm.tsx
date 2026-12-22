"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signIn, signUp } from "@/lib/auth-client";
import { BrandedLogo } from "@/components/BrandedLogo";
import { IconCheck } from "@/components/icons";
import { Alert, Button, Field, inputClass } from "@/components/ui";

const PERKS = [
  "Image ads written and designed for your business",
  "Long videos cut into captioned vertical clips",
  "Schedule to YouTube, TikTok and Instagram",
];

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
  const [showPassword, setShowPassword] = useState(false);
  // Keep ?next= and ?email= (e.g. from an invite link) when switching between sign in and sign up.
  const [search, setSearch] = useState("");
  useEffect(() => setSearch(window.location.search), []);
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
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-ink-800 bg-ink-900 p-10 lg:flex">
        <div className="glow pointer-events-none absolute inset-0" />
        <div className="relative">
          <BrandedLogo />
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold tracking-tight">
            Ads, <span className="text-gradient">done for you.</span>
          </h2>
          <ul className="mt-8 flex flex-col gap-4">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-zinc-300">
                <span className="flex size-6 items-center justify-center rounded-full bg-brand-500/20 text-brand-300">
                  <IconCheck className="size-3.5" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-zinc-500">© {new Date().getFullYear()} Content4You</p>
      </div>

      <main className="flex flex-col justify-center px-6 py-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <BrandedLogo />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{signup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {signup ? "Next you'll pick a plan. Cancel any time." : "Sign in to your workspace."}
          </p>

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
              <div className="relative">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  minLength={8}
                  required
                  className={`${inputClass} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 px-3 text-xs text-zinc-400 hover:text-zinc-200"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </Field>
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
        </div>
      </main>
    </div>
  );
}
