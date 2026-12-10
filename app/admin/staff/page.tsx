import type { Metadata } from "next";
import { StaffView } from "./view";

export const metadata: Metadata = { title: "Staff & roles" };
export default function Page() {
  return <StaffView />;
}
