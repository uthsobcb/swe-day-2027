import type { EventConfig } from "@/types";

/**
 * Single source of truth for event facts.
 * Anything `null` renders as an "announcement coming soon" placeholder across the site.
 * Only fill a value once the organizing committee confirms it.
 */
export const event: EventConfig = {
  name: "SWE-DAY 2027",
  shortName: "SWE-DAY",
  year: 2027,
  organizer: {
    department: "Department of Software Engineering",
    university: "Daffodil International University",
  },
  taglines: {
    primary: "Build. Compete. Connect. Celebrate.",
    secondary: "One Department. One Community. Infinite Possibilities.",
    phrases: [
      "Beyond the Classroom. Beyond the Code.",
      "Where Ideas Become Experiences.",
      "More Than Code. More Than a Festival.",
      "The Ultimate Software Engineering Experience.",
      "Code by Day. Celebrate by Night.",
      "Your Ideas. Your Stage. Your Festival.",
    ],
  },
  // 28 January 2027. 08:00 = start of registration in the tentative schedule (Asia/Dhaka, +06:00).
  date: "2027-01-28T08:00:00+06:00",
  timezone: "Asia/Dhaka",
  venue: null,
  plannedAttendance: { students: 1500, faculty: 100, total: 1600 },
  registration: {
    endpoint: process.env.NEXT_PUBLIC_REGISTRATION_ENDPOINT || null,
    deadline: null,
    fee: null,
    paymentGateway: null,
  },
  contact: { email: null, phone: null, sponsorship: null },
  socials: [],
  magazine: { submissionUrl: null, publicationUrl: null },
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
};

export const TBA = "To be announced";
