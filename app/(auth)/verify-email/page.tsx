import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/app-kit";
import { VerifyEmailView } from "@/features/auth/VerifyEmailView";

export const metadata: Metadata = { title: "Verify your email" };
export default function Page() {
  return <Suspense fallback={<LoadingBlock rows={3} />}><VerifyEmailView /></Suspense>;
}
