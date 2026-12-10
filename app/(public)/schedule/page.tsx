import type { Metadata } from "next";
import { Schedule } from "@/components/schedule/Schedule";

export const metadata: Metadata = { title: "Schedule", description: "Tentative SWE-DAY 2027 festival timetable with parallel venue tracks.", alternates: { canonical: "/schedule" } };

export default function Page() {
  return <div className="pt-16"><Schedule headingLevel={1} /></div>;
}
