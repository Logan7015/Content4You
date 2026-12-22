import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export const metadata: Metadata = { title: "Choose a new password | Content4You" };

export default function Page() {
  return <ResetPasswordForm />;
}
