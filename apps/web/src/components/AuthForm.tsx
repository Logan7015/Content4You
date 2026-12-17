"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signIn, signUp } from "@/lib/auth-client";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const res =
      mode === "signup"
        ? await signUp.email({ email, password, name: String(form.get("name")) })
        : await signIn.email({ email, password });
    setPending(false);
    if (res.error) return setError(res.error.message ?? "Something went wrong");
    router.push("/dashboard");
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2";
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <h1 className="text-2xl font-semibold">{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {mode === "signup" && <input name="name" placeholder="Business name" required className={input} />}
        <input name="email" type="email" placeholder="Email" required className={input} />
        <input name="password" type="password" placeholder="Password" minLength={8} required className={input} />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button disabled={pending} className="rounded-lg bg-white py-2 font-medium text-black disabled:opacity-50">
          {pending ? "Please wait…" : mode === "signup" ? "Sign up" : "Sign in"}
        </button>
      </form>
      <p className="text-sm text-zinc-400">
        {mode === "signup" ? (
          <>Already have an account? <Link href="/login" className="underline">Sign in</Link></>
        ) : (
          <>New here? <Link href="/signup" className="underline">Create an account</Link></>
        )}
      </p>
    </main>
  );
}
