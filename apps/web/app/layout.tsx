import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cheenu's Workspace",
  icons: { icon: { url: "/workspace-logo.webp", type: "image/webp" }, apple: { url: "/workspace-logo.webp" } },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
