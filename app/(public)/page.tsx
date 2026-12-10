import { Hero } from "@/components/sections/Hero";
import { Marquee } from "@/components/sections/Marquee";
import { About } from "@/components/sections/About";
import { Segments } from "@/components/sections/Segments";
import { Story } from "@/components/sections/Story";
import { Explore } from "@/components/sections/Explore";
import { Schedule } from "@/components/schedule/Schedule";
import { Concert } from "@/components/sections/Concert";
import { Speakers } from "@/components/sections/Speakers";
import { Gallery } from "@/components/sections/Gallery";
import { Magazine } from "@/components/sections/Magazine";
import { WhyJoin } from "@/components/sections/WhyJoin";
import { Countdown } from "@/components/sections/Countdown";
import { Sponsors } from "@/components/sections/Sponsors";
import { FAQ } from "@/components/sections/FAQ";
import { faqs } from "@/config/faqs";
import { FinalCTA } from "@/components/sections/FinalCTA";
import { JsonLd } from "@/components/layout/JsonLd";

export default function Home() {
  return (
    <>
      <JsonLd faqs={faqs} />
      <Hero />
      <Marquee />
      <About />
      <Segments />
      <Story />
      <Explore />
      <Schedule />
      <Concert />
      <Speakers />
      <Gallery />
      <Magazine />
      <WhyJoin />
      <Countdown />
      <Sponsors />
      <FAQ />
      <FinalCTA />
    </>
  );
}
