import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";

export const metadata: Metadata = { title: "Terms & Conditions", alternates: { canonical: "/terms" } };

export default function Page() {
  return (
    <LegalPage title="Terms & Conditions">
      <p>These draft terms will be finalised by the organizing committee before registration opens.</p>
      <h2>Registration</h2>
      <p>Provide accurate information. Registering doesn&apos;t guarantee a place in a segment where capacity limits apply. Any limits will be announced.</p>
      <h2>Schedule & changes</h2>
      <p>The schedule is tentative. Times, venues and formats may change. Official updates will be posted on this website.</p>
      <h2>Conduct</h2>
      <p>Everyone at SWE-DAY is expected to be respectful, follow university rules and follow each segment&apos;s rules once published.</p>
      <h2>Fees & refunds</h2>
      <p>Any registration fee and refund policy will be announced before payments are accepted.</p>
    </LegalPage>
  );
}
