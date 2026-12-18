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
  // 27 January 2027 (moved from the 28th by the organizers, 14 Dec 2026). 08:00 = start of registration in the tentative schedule (Asia/Dhaka, +06:00).
  date: "2027-01-27T08:00:00+06:00",
  timezone: "Asia/Dhaka",
  venue: null,
  plannedAttendance: { students: 1500, faculty: 100, total: 1600 },
  registration: {
    endpoint: process.env.NEXT_PUBLIC_REGISTRATION_ENDPOINT || null,
    deadline: null,
    // Confirmed by the organizers on 12 Nov 2026. Collection switches on with the payments module.
    fees: {
      base: { student: 500, faculty: 1000, alumni: 500, guest: 500, externalParticipant: 500 },
      perSegment: 200,
      chargedOnApproval: ["project-showcase"],
      // Included with every registration: Career & Networking, the live band (organizers, 13 Dec 2026) and the cultural program (18 Dec 2026).
      freeSegments: ["alumni-connect", "workshops", "guest-talks", "cultural-performance", "live-band"],
    },
    paymentGateway: null,
  },
  contact: { email: null, phone: null, sponsorship: null },
  socials: [],
  magazine: { submissionUrl: null, publicationUrl: null },
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
};

export const TBA = "To be announced";
