import type { Metadata } from "next";
import { Gallery } from "@/components/sections/Gallery";

export const metadata: Metadata = { title: "Gallery", description: "Moments from the SWE community.", alternates: { canonical: "/gallery" } };

export default function Page() {
  return <Gallery headingLevel={1} />;
}
