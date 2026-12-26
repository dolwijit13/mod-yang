import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { SwRegister } from "@/components/SwRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "mod-yang (หมดยัง)",
  description: "Personal home inventory and restock checklist PWA",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "หมดยัง",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#2D5A43",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read per-request nonce header so pages stay dynamically rendered with fresh CSP nonces
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") ?? undefined;

  return (
    <html lang="th" data-nonce={nonce}>
      <body className="min-h-dvh bg-[var(--bg)] text-[var(--ink)] antialiased">
        <SwRegister />
        {children}
      </body>
    </html>
  );
}
