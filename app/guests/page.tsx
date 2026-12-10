import type { Metadata } from "next";
import { Speakers } from "@/components/sections/Speakers";

export const metadata: Metadata = { title: "Guests & Speakers", description: "Special guests, industry professionals, academics, alumni, mentors and judges at SWE-DAY 2027.", alternates: { canonical: "/guests" } };

export default function Page() {
  return <div className="pt-16"><Speakers headingLevel={1} /></div>;
}
