import type { Metadata } from "next";
import { TicketPage } from "@/features/portal-core/TicketPage";

export const metadata: Metadata = { title: "My ticket" };
export default function Page() {
  return <TicketPage />;
}
