import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Content4You",
  description: "Turn one long video into YouTube edits and captioned shorts, posted for you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
