import type { Speaker, SpeakerRole, Accent } from "@/types";

/** Add confirmed speakers here. Until then the site shows designed announcement slots. */
export const speakers: Speaker[] = [];

export const speakerSlots: { role: SpeakerRole; accent: Accent; blurb: string }[] = [
  { role: "Special Guest", accent: "yellow", blurb: "A headline voice to open the day." },
  { role: "Industry Professional", accent: "blue", blurb: "People shipping software at scale." },
  { role: "Academic Speaker", accent: "violet", blurb: "Research that shapes what comes next." },
  { role: "Alumni", accent: "ice", blurb: "Graduates who walked these corridors." },
  { role: "Workshop Mentor", accent: "lime", blurb: "Hands-on guides for practical sessions." },
  { role: "Competition Judge", accent: "coral", blurb: "The experts deciding who takes the crown." },
];
