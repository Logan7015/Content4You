import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/ForgotPasswordForm";

export const metadata: Metadata = { title: "Forgot password | Content4You" };

export default function Page() {
  return <ForgotPasswordForm />;
}
