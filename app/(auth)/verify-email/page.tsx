import type { Metadata } from "next";
import { VerifyEmailView } from "@/features/auth/VerifyEmailView";

export const metadata: Metadata = { title: "Verify your email" };
export default function Page() {
  return <VerifyEmailView />;
}
