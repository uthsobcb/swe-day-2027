import type { ScheduleCategory, ScheduleEntry, Venue } from "@/types";
import type { Accent } from "@/types";

/** TENTATIVE preliminary schedule, preserved as supplied by the organizing committee (overlaps included). */
export const scheduleIsTentative = true;

export const venues: Venue[] = [
  { id: "auditorium", name: "New Auditorium", short: "Auditorium" },
  { id: "ssk", name: "Shadhinota Sammelon Kendro", short: "Sammelon Kendro" },
  { id: "seminar", name: "Aminul Islam Seminar Hall", short: "Seminar Hall" },
  { id: "labs", name: "Lab Rooms", short: "Labs" },
  { id: "futsal", name: "Futsal Ground", short: "Futsal" },
  { id: "ground", name: "Main Ground", short: "Main Ground" },
];

export const scheduleCategories: { id: ScheduleCategory; label: string; accent: Accent }[] = [
  { id: "ceremony", label: "Ceremony", accent: "blue" },
  { id: "competition", label: "Competition", accent: "yellow" },
  { id: "research", label: "Research & Showcase", accent: "violet" },
  { id: "career", label: "Talks & Career", accent: "ice" },
  { id: "sports", label: "Sports", accent: "lime" },
  { id: "entertainment", label: "Entertainment", accent: "coral" },
  { id: "logistics", label: "Logistics", accent: "paper" },
];

export const schedule: ScheduleEntry[] = [
  // 8:00–9:00 Registration & Preparation
  { id: "reg", start: "08:00", end: "09:00", title: "Participant Registration & Guest Reception", venues: ["ssk"], category: "logistics" },
  { id: "setup", start: "08:00", end: "09:00", title: "Exhibition & Poster Presentation Setup", venues: ["ssk"], category: "logistics", segments: ["project-showcase", "research-poster"] },
  { id: "reg-alumni", start: "08:00", end: "09:00", title: "Alumni, Speaker & Workshop Registration", venues: ["seminar"], category: "logistics", segments: ["alumni-connect", "workshops"] },
  { id: "reg-teams", start: "08:00", end: "09:00", title: "Hackathon & CTF Team Registration", venues: ["labs"], category: "logistics", segments: ["ai-hackathon", "capture-the-flag"] },
  { id: "reg-sports", start: "08:00", end: "09:00", title: "Sports Team Registration & Preparation", venues: ["futsal", "ground"], category: "logistics", segments: ["futsal", "outdoor-sports"] },

  { id: "opening", start: "09:00", end: "09:30", title: "Opening Ceremony & Inauguration", venues: ["auditorium"], category: "ceremony" },
  { id: "welcome", start: "09:30", end: "10:00", title: "Welcome Address", venues: ["auditorium"], category: "ceremony" },

  // 9:00–16:00 Parallel activities
  { id: "hack-ctf", start: "09:00", end: "16:00", title: "AI Hackathon & CTF Competition", venues: ["labs"], category: "competition", segments: ["ai-hackathon", "capture-the-flag"] },
  { id: "posters", start: "09:00", end: "16:00", title: "Research Poster Presentation & Judging", venues: ["ssk"], category: "research", segments: ["research-poster"] },
  { id: "showcase", start: "09:00", end: "16:00", title: "Project Showcase & Exhibition", venues: ["ssk"], category: "research", segments: ["project-showcase"] },
  { id: "alumni", start: "09:00", end: "16:00", title: "Alumni Connect, Workshops & Seminars", venues: ["seminar"], category: "career", segments: ["alumni-connect", "workshops"] },
  { id: "futsal", start: "09:00", end: "16:00", title: "Futsal Competition", venues: ["futsal"], category: "sports", segments: ["futsal"] },
  { id: "outdoor", start: "09:00", end: "16:00", title: "Outdoor Sports Competitions", venues: ["ground"], category: "sports", segments: ["outdoor-sports"] },

  { id: "talks", start: "10:00", end: "11:00", title: "Special Guest Talks", venues: ["auditorium"], category: "career", segments: ["guest-talks"] },
  { id: "panel", start: "11:00", end: "12:00", title: "Panel Discussion", venues: ["auditorium"], category: "career", segments: ["guest-talks"] },
  { id: "network", start: "12:00", end: "12:30", title: "Guest Interaction & Networking", venues: ["auditorium"], category: "career" },
  { id: "lunch", start: "12:30", end: "13:30", title: "Lunch Distribution", venues: ["ssk"], category: "logistics" },
  { id: "talk2", start: "13:30", end: "14:00", title: "Special Guest Talk & Discussion", venues: ["auditorium"], category: "career", segments: ["guest-talks"] },
  { id: "cultural", start: "14:00", end: "16:00", title: "Cultural Performance", venues: ["auditorium"], category: "entertainment", segments: ["cultural-performance"] },

  { id: "finals-comp", start: "15:30", end: "16:00", title: "Competition Final Submissions & Evaluation", venues: ["labs"], category: "competition", segments: ["ai-hackathon", "capture-the-flag"] },
  { id: "finals-poster", start: "15:30", end: "16:00", title: "Final Poster Judging", venues: ["ssk"], category: "research", segments: ["research-poster"] },
  { id: "finals-sport", start: "15:30", end: "16:00", title: "Sports Final Matches", venues: ["futsal", "ground"], category: "sports", segments: ["futsal", "outdoor-sports"] },

  { id: "prize", start: "16:00", end: "16:30", title: "Prize Giving Ceremony & Winner Recognition", venues: ["auditorium"], category: "ceremony" },
  { id: "publication", start: "16:00", end: "17:00", title: "Publication Launch & Distribution", venues: ["ssk"], category: "research" },
  { id: "closing", start: "16:30", end: "17:00", title: "Closing Ceremony & Vote of Thanks", venues: ["auditorium"], category: "ceremony" },
  { id: "band", start: "16:00", end: "18:30", title: "Live Band Performance", venues: ["ssk"], category: "entertainment", segments: ["live-band"] },
  { id: "band-end", start: "18:30", end: "19:00", title: "Band Conclusion & Audience Departure", venues: ["ssk"], category: "entertainment", segments: ["live-band"] },
];

export const unscheduledNote = "Bug Hunting: time slot to be announced.";

export const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

export const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ampm}`;
};

export const venueName = (id: string) => venues.find((v) => v.id === id)?.name ?? id;
export const scheduleFor = (slug: string) => schedule.filter((e) => e.segments?.includes(slug));
