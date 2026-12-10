import type { Metadata } from "next";
import { Sponsors } from "@/components/sections/Sponsors";

export const metadata: Metadata = { title: "Sponsors & Partners", description: "Sponsorship and partnership at SWE-DAY 2027.", alternates: { canonical: "/sponsors" } };

export default function Page() {
  return <div className="pt-16"><Sponsors headingLevel={1} /></div>;
}
