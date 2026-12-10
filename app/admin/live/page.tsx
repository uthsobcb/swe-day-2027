import type { Metadata } from "next";
import { LiveView } from "./view";

export const metadata: Metadata = { title: "Live operations" };
export default function Page() {
  return <LiveView />;
}
