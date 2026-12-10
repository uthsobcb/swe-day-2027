import type { Metadata } from "next";
import { About } from "@/components/sections/About";
import { WhyJoin } from "@/components/sections/WhyJoin";

export const metadata: Metadata = { title: "About", description: "SWE-DAY 2027: more than just code. One department, one community, infinite possibilities.", alternates: { canonical: "/about" } };

export default function Page() {
  return (
    <>
      <h1 className="sr-only">About SWE-DAY 2027</h1>
      <About />
      <WhyJoin />
    </>
  );
}
