export type Accent = "blue" | "navy" | "ink" | "paper" | "yellow" | "lime" | "violet" | "coral" | "ice";

/** Value that is either confirmed, or explicitly pending an announcement. `null` = not yet announced. */
export type Pending<T> = T | null;

export type EventConfig = {
  name: string;
  shortName: string;
  year: number;
  organizer: { department: string; university: string };
  taglines: { primary: string; secondary: string; phrases: string[] };
  /** ISO 8601 with +06:00 offset (Asia/Dhaka). null until confirmed. */
  date: Pending<string>;
  timezone: "Asia/Dhaka";
  venue: Pending<{ name: string; address: string }>;
  plannedAttendance: { students: number; faculty: number; total: number };
  registration: {
    /** POST endpoint for registrations. null = frontend demo mode, nothing is submitted. */
    endpoint: Pending<string>;
    deadline: Pending<string>;
    /**
     * Fees in whole BDT. `base` is the event registration per participant category (required before
     * joining any segment); `perSegment` is charged per person for each segment, except segments in
     * `chargedOnApproval`, which are charged only once the team is selected.
     */
    fees: Pending<{ base: Record<"student" | "faculty" | "alumni" | "guest" | "externalParticipant", number>; perSegment: number; chargedOnApproval: string[]; freeSegments: string[] }>;
    paymentGateway: Pending<{ name: string }>;
  };
  contact: {
    email: Pending<string>;
    phone: Pending<string>;
    sponsorship: Pending<string>;
  };
  socials: { label: string; href: string }[];
  magazine: { submissionUrl: Pending<string>; publicationUrl: Pending<string> };
  siteUrl: string;
};

export type SegmentCategory = "tech" | "research" | "career" | "sports" | "entertainment";

export type Segment = {
  slug: string;
  name: string;
  short: string;
  category: SegmentCategory;
  group: string;
  accent: Accent;
  /** secondary accent for dual-tone segments */
  accent2?: Accent;
  art: SegmentArtKey;
  description: string;
  cta: string;
  objectives: string[];
  /** Bento sizing on the home grid */
  size: "xl" | "lg" | "md" | "sm";
  /** Whether it's a competition (registration step 3 then offers team fields) */
  competitive: boolean;
  details: {
    eligibility: Pending<string>;
    participation: Pending<"Individual" | "Team" | "Individual or Team">;
    teamSize: Pending<string>;
    rules: Pending<string[]>;
    judging: Pending<string[]>;
    prize: Pending<string>;
    deadline: Pending<string>;
    requirements: Pending<string[]>;
  };
  faqs: { q: string; a: string }[];
};

export type SegmentArtKey =
  | "hackathon" | "ctf" | "bug" | "showcase" | "poster" | "alumni"
  | "workshop" | "talks" | "futsal" | "outdoor" | "cultural" | "band";

export type VenueId = "auditorium" | "ssk" | "seminar" | "labs" | "futsal" | "ground";
export type Venue = { id: VenueId; name: string; short: string };

export type ScheduleCategory = "ceremony" | "competition" | "research" | "career" | "sports" | "entertainment" | "logistics";

export type ScheduleEntry = {
  id: string;
  /** 24h "HH:MM" local Asia/Dhaka time */
  start: string;
  end: string;
  title: string;
  venues: VenueId[];
  category: ScheduleCategory;
  segments?: string[];
  note?: string;
};

export type SpeakerRole = "Special Guest" | "Industry Professional" | "Academic Speaker" | "Alumni" | "Workshop Mentor" | "Competition Judge";
export type Speaker = {
  id: string;
  name: string;
  role: SpeakerRole;
  title: string;
  organization: string;
  bio: string;
  photo?: string;
  accent: Accent;
};

export type SponsorTier = "Title Sponsor" | "Platinum Sponsors" | "Gold Sponsors" | "Silver Sponsors" | "Technology Partners" | "Media Partners" | "Community Partners";
export type Sponsor = { name: string; tier: SponsorTier; logo: string; href?: string };

export type GalleryItem = { src: string; alt: string; caption: string; width: number; height: number };

export type NavItem = { label: string; href: string; id: string };
