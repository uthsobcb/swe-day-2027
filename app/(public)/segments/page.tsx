import type { Metadata } from "next";
import { Segments } from "@/components/sections/Segments";

export const metadata: Metadata = { title: "Event Segments", description: "Twelve SWE-DAY 2027 segments: AI Hackathon, CTF, Bug Hunting, Project Showcase, Research Posters, Alumni Connect, Workshops, Talks, Futsal, Outdoor Sports, Cultural and Live Band.", alternates: { canonical: "/segments" } };

export default function Page() {
  return <div className="pt-16"><Segments headingLevel={1} /></div>;
}
