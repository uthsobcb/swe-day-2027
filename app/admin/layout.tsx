import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminShell } from "./shell";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin | SWE-DAY 2027" }, robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  // Shell reads the URL (breadcrumbs, active nav), so it streams inside Suspense.
  return <Suspense fallback={<div className="min-h-svh bg-paper" />}><AdminShell>{children}</AdminShell></Suspense>;
}
