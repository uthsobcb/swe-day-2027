import { event } from "@/config/event";
import type { CheckpointId, Role } from "@/types/platform";

/**
 * DEMO-ONLY settings. Nothing here is an announced event fact.
 */

/** Placeholder amount used ONLY to give fictional payment records numbers. Not an announced fee. */
export const SAMPLE_FEE_BDT = 500;
export const samplePaymentMethods = ["Mobile banking", "Bank transfer", "Cash at desk"] as const;

/** A planning target, not a registration count. */
export const PLANNED_CAPACITY = event.plannedAttendance;

/** Fixed "now" for seeded data so the demo database is deterministic. */
export const SEED_NOW = "2026-12-10T12:00:00+06:00";
export const EVENT_DAY = "2027-01-27";

/** Demo email verification code shown on screen. Not a real verification. */
export const DEMO_VERIFICATION_CODE = "270128";

export const checkpoints: { id: CheckpointId; label: string; location: string; requires: "valid_ticket" | "segment" }[] = [
  { id: "main", label: "Main event entry", location: "Main gate", requires: "valid_ticket" },
  { id: "competition", label: "Competition venue entry", location: "Lab rooms", requires: "segment" },
  { id: "lunch", label: "Lunch distribution", location: "Shadhinota Sammelon Kendro", requires: "valid_ticket" },
  { id: "tshirt", label: "T-shirt collection", location: "Registration desk", requires: "valid_ticket" },
  { id: "concert", label: "Concert entry", location: "Shadhinota Sammelon Kendro", requires: "valid_ticket" },
];

/** Demo personas for the role switcher. All fictional. */
export const personas: { role: Role; userId: string; blurb: string }[] = [
  { role: "participant", userId: "u-p-0001", blurb: "Registered for Hackathon, Posters and Futsal. Valid ticket." },
  { role: "team_leader", userId: "u-p-0002", blurb: "Leads a hackathon team with an open invitation." },
  { role: "coordinator", userId: "u-coord-1", blurb: "Coordinates the AI Hackathon and CTF." },
  { role: "judge", userId: "u-judge-1", blurb: "Judges Hackathon and Research Posters." },
  { role: "volunteer", userId: "u-vol-1", blurb: "Runs the main entry scanner." },
  { role: "admin", userId: "u-admin-1", blurb: "Event administrator." },
  { role: "super_admin", userId: "u-super-1", blurb: "Full access, including staff & roles." },
];
