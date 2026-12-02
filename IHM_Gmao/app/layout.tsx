import type { Metadata, Viewport } from "next";
import { OfflineManager } from "@/components/OfflineManager";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = { title: "AMDEC", description: "AMDEC : gestion de maintenance assistée par ordinateur (GMAO)", appleWebApp: { capable: true, title: "AMDEC" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1E2A32", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preload" href="/fonts/ibm-plex-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="bg-paper font-sans text-ink antialiased">
        <OfflineManager />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
