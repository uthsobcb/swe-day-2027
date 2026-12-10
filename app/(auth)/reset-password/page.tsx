import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/app-kit";
import { ResetPasswordView } from "@/features/auth/PasswordViews";

export const metadata: Metadata = { title: "Reset password" };
export default function Page() {
  return <Suspense fallback={<LoadingBlock rows={3} />}><ResetPasswordView mode="reset" /></Suspense>;
}
