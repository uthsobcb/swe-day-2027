import type { Metadata } from "next";
import { CheckInView } from "./view";

export const metadata: Metadata = { title: "Check-in" };
export default function Page() {
  return <CheckInView />;
}
