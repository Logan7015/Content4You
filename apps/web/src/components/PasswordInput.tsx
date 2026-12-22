"use client";
import { useState } from "react";
import { inputClass } from "@/components/ui";

/** Password box with a Show/Hide button. */
export function PasswordInput({ name, autoComplete }: { name: string; autoComplete: "current-password" | "new-password" }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        name={name}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={8}
        maxLength={128}
        required
        className={`${inputClass} pr-16`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 px-3 text-xs text-zinc-400 hover:text-zinc-200"
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}
