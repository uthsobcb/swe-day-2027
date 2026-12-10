import type { Metadata, Viewport } from "next";
import { ViewTransition } from "react";
import { JetBrains_Mono, Manrope, Space_Grotesk } from "next/font/google";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SmoothScroll } from "@/components/animations/SmoothScroll";
import { event } from "@/config/event";
import "./globals.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" });
const body = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

const description = `${event.taglines.primary} The festival of the ${event.organizer.department}, ${event.organizer.university}: hackathon, CTF, research, project showcase, sports, culture and live music.`;

export const metadata: Metadata = {
  metadataBase: new URL(event.siteUrl),
  title: { default: `${event.name} | The Ultimate Software Engineering Experience`, template: `%s | ${event.name}` },
  description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: event.name, title: event.name, description, locale: "en_US" },
  twitter: { card: "summary_large_image", title: event.name, description },
};

export const viewport: Viewport = { themeColor: "#3C73BE" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-yellow focus:px-4 focus:py-2 focus:font-bold">
          Skip to content
        </a>
        <SmoothScroll />
        <Navbar />
        <ViewTransition>
          <main id="main">{children}</main>
        </ViewTransition>
        <Footer />
      </body>
    </html>
  );
}
