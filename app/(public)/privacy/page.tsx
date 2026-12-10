import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy", alternates: { canonical: "/privacy" } };

export default function Page() {
  return (
    <LegalPage title="Privacy Policy">
      <p>This draft explains how SWE-DAY 2027 intends to handle personal information. The organizing committee will finalise it before registration opens.</p>
      <h2>What we collect</h2>
      <p>Registration asks for your name, student ID, university, department, batch, email, phone number, the segments you choose, and optional details such as team information, T-shirt size, dietary preferences and accessibility needs.</p>
      <h2>Why</h2>
      <p>Only to organise the event: confirming participation, planning venues and food, forming teams and contacting you about SWE-DAY 2027.</p>
      <h2>Sharing</h2>
      <p>Your details are not sold. They are shared only with organizers who need them to run the event, and with a payment provider if a fee applies.</p>
      <h2>Contact</h2>
      <p>Contact details for privacy questions will be published here.</p>
    </LegalPage>
  );
}
