import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LeagueProvider } from "@/store/league-store";
import { AppShell } from "@/components/layout/app-shell";
import { PwaRegistrar } from "@/components/pwa-registrar";

export const metadata: Metadata = {
  title: "Clausulazo — Liga Fantasy 1v1",
  description:
    "Liga Fantasy de La Liga con duelos 1v1, cláusulas privadas a ciegas con comisión por tanteo y Playoffs con Draft.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Clausulazo",
  },
};

export const viewport: Viewport = {
  themeColor: "#14532D",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased">
        <PwaRegistrar />
        <LeagueProvider>
          <AppShell>{children}</AppShell>
        </LeagueProvider>
      </body>
    </html>
  );
}
