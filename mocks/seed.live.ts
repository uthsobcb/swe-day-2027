import type { DemoDB } from "@/types/platform";

/**
 * Swapped in for mocks/seed.ts by next.config.ts in live builds, so no fictional demo
 * records ship to production browsers. Every list is empty.
 */
export function createSeed(): DemoDB {
  return {
    users: [], staffRoles: [], participants: [], registrations: [], payments: [], tickets: [], checkIns: [], segmentAdmin: [], customSegments: [],
    segmentRegistrations: [], teams: [], teamMembers: [], invitations: [], forms: [], submissions: [], judges: [], assignments: [], rubrics: [],
    evaluations: [], resultSets: [], schedule: [], scheduleStatus: "draft", announcements: [], notifications: [], certificates: [], auditLogs: [], favorites: {}, counters: {}, paymentAccounts: [],
  };
}
