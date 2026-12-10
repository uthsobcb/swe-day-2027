import type { Metadata } from "next";
import { ForgotPasswordView } from "@/features/auth/PasswordViews";

export const metadata: Metadata = { title: "Forgot password" };
export default function Page() {
  return <ForgotPasswordView />;
}
