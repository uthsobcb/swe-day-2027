import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/app-kit";
import { LoginView } from "@/features/auth/LoginView";

export const metadata: Metadata = { title: "Log in" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingBlock rows={3} />}>
      <LoginView />
    </Suspense>
  );
}
