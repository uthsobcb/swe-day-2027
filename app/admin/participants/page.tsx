import type { Metadata } from "next";
import { ParticipantsView } from "./view";

export const metadata: Metadata = { title: "Participants" };
export default function Page() {
  return <ParticipantsView />;
}
