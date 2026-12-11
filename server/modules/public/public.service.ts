import "server-only";
import { speakers } from "@/config/speakers";
import { sponsors } from "@/config/sponsors";
import { currentEvent, eventRegistrationOpen } from "@/server/modules/event/event.service";

/** Only published, non-sensitive event facts. Unconfirmed values stay null. */
export async function publicEvent() {
  const ev = await currentEvent();
  return {
    name: ev.eventName,
    slug: ev.eventSlug,
    year: ev.eventYear,
    date: ev.eventDate,
    timezone: ev.timezone,
    organizer: ev.organizer,
    description: ev.description,
    participantCategories: ev.participantCategories,
    contact: ev.contactInformation ?? {},
  };
}

export async function registrationStatus() {
  const ev = await currentEvent();
  const limit = ev.maximumParticipants;
  return {
    open: eventRegistrationOpen(ev),
    opensAt: ev.registrationOpensAt,
    closesAt: ev.registrationClosesAt,
    capacityLimited: limit != null,
    remaining: limit == null ? null : Math.max(0, limit - ev.reservedCount),
    emailVerificationRequired: ev.emailVerificationRequired,
    manualApprovalRequired: ev.manualApprovalRequired,
    paymentRequired: ev.paymentRequired,
  };
}

/** Speakers and sponsors are confirmed by organizers in config/ (empty until announced). */
export const publicSpeakers = async () => speakers;
export const publicSponsors = async () => sponsors;
