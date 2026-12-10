import { Suspense } from "react";
import type { Metadata } from "next";
import { JudgeShell } from "./shell";

export const metadata: Metadata = { title: "Judge Portal", robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  // Shell reads the URL (breadcrumbs, active nav), so it streams inside Suspense.
  return <Suspense fallback={<div className="min-h-svh bg-paper" />}><JudgeShell>{children}</JudgeShell></Suspense>;
}
