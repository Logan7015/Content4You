import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Create your account | Content4You" };

export default function Page() {
  return <AuthForm mode="signup" />;
}
