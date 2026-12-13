/**
 * Idempotent seed of event configuration from the existing frontend config (config/*).
 * Re-running never overwrites values organizers changed later ($setOnInsert), and never creates
 * participants, payments or other personal records.
 *
 *   npm run db:seed            # production-safe: registration stays closed
 *   npm run db:seed -- --dev   # development only: also opens registration for local testing
 */
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { event } from "@/config/event";
import { schedule, venues } from "@/config/schedule";
import { checkpoints } from "@/config/demo";
import { segments } from "@/config/segments";
import { defaultWorkflow } from "@/config/workflows";
import { CURRENT_EVENT_SLUG } from "@/server/config/constants";
import { connectDb } from "@/server/database/connection";
import { Checkpoint, EventSettings, ScheduleActivity, Segment, Venue } from "@/server/models";

const participation = { Individual: "individual", Team: "team", "Individual or Team": "both" } as const;

/** "HH:MM" on the event's local date (+06:00) → UTC Date. */
const atLocal = (date: Date, hhmm: string) => {
  const day = new Date(date.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${day}T${hhmm}:00+06:00`);
};

async function main() {
  const { values } = parseArgs({ options: { dev: { type: "boolean", default: false } } });
  if (values.dev && process.env.NODE_ENV === "production") throw new Error("--dev cannot be used in production.");
  await connectDb();

  const ev = await EventSettings.findOneAndUpdate(
    { eventSlug: CURRENT_EVENT_SLUG },
    {
      $setOnInsert: {
        eventName: event.name,
        eventSlug: CURRENT_EVENT_SLUG,
        eventYear: event.year,
        eventDate: event.date ? new Date(event.date) : null,
        timezone: event.timezone,
        organizer: `${event.organizer.department}, ${event.organizer.university}`,
        description: event.taglines.primary,
        planningCapacityReference: event.plannedAttendance.total,
        maximumParticipants: null,
        feeConfiguration: { currency: "BDT", byCategory: {} },
        paymentRequired: false,
        registrationEnabled: false,
        contactInformation: event.contact,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();
  console.log(`event: ${ev!.eventName}`);

  for (const v of venues) {
    await Venue.updateOne({ eventId: ev!._id, key: v.id }, { $setOnInsert: { name: v.name, shortName: v.short } }, { upsert: true });
  }
  const venueIds = new Map((await Venue.find({ eventId: ev!._id }).lean()).map((v) => [v.key, v._id]));
  console.log(`venues: ${venueIds.size}`);

  for (const s of segments) {
    const wf = defaultWorkflow[s.slug];
    await Segment.updateOne(
      { eventId: ev!._id, slug: s.slug },
      {
        $setOnInsert: {
          name: s.name,
          shortName: s.short,
          shortDescription: s.description,
          description: s.description,
          category: s.category,
          accentColor: s.accent,
          accentColor2: s.accent2 ?? null,
          illustration: s.art,
          workflow: wf?.workflow ?? "session",
          teamRequired: wf ? wf.teamBased : null,
          participationType: s.details.participation ? participation[s.details.participation] : null,
          rules: s.details.rules,
          venueIds: schedule.filter((e) => e.segments?.includes(s.slug)).flatMap((e) => e.venues).filter((k, i, a) => a.indexOf(k) === i).map((k) => venueIds.get(k)!),
          publicationStatus: "published",
          lifecycleStatus: "upcoming",
        },
      },
      { upsert: true },
    );
  }
  // Confirmed fees: filled only where none are set yet, so organizer edits are never overwritten.
  const fees = event.registration.fees;
  if (fees) {
    const byCategory = Object.fromEntries(Object.entries(fees.base).map(([k, bdt]) => [k, bdt * 100]));
    await EventSettings.updateOne({ _id: ev!._id, "feeConfiguration.byCategory": { $in: [{}, null] } }, { $set: { feeConfiguration: { currency: "BDT", byCategory } } });
    for (const s of segments) {
      const onApproval = fees.chargedOnApproval.includes(s.slug);
      await Segment.updateOne(
        { eventId: ev!._id, slug: s.slug, feeMinorUnits: null },
        { $set: { feeMinorUnits: fees.freeSegments.includes(s.slug) ? 0 : fees.perSegment * 100, feeChargedOn: onApproval ? "approval" : "registration", ...(onApproval ? { approvalRequired: true } : {}) } },
      );
    }
  }

  const segIds = new Map((await Segment.find({ eventId: ev!._id }).select("slug").lean()).map((s) => [s.slug, s._id]));
  console.log(`segments: ${segIds.size}`);

  for (const a of schedule) {
    const date = ev!.eventDate;
    await ScheduleActivity.updateOne(
      { eventId: ev!._id, key: a.id },
      {
        $setOnInsert: {
          title: a.title,
          description: a.note ?? "",
          localStartTime: a.start,
          localEndTime: a.end,
          startsAt: date ? atLocal(date, a.start) : null,
          endsAt: date ? atLocal(date, a.end) : null,
          category: a.category,
          segmentIds: (a.segments ?? []).map((sl) => segIds.get(sl)!).filter(Boolean),
          venueIds: a.venues.map((k) => venueIds.get(k)!),
          publicationStatus: "published",
        },
      },
      { upsert: true },
    );
  }
  console.log(`schedule activities: ${schedule.length}`);

  // Checkpoints the event plans to run (entry, competitions, lunch, T-shirt, concert). Organizers edit them in the admin API.
  const CP_TYPE = { main: "entry", competition: "segment", lunch: "resource", tshirt: "resource", concert: "access" } as const;
  for (const c of checkpoints) {
    await Checkpoint.updateOne(
      { eventId: ev!._id, slug: c.id },
      { $setOnInsert: { name: c.label, type: CP_TYPE[c.id], location: c.location, resourceType: CP_TYPE[c.id] === "resource" ? c.id : null, status: "active" } },
      { upsert: true },
    );
  }
  console.log(`checkpoints: ${checkpoints.length}`);

  if (values.dev) {
    await EventSettings.updateOne({ _id: ev!._id }, { $set: { registrationEnabled: true } });
    await Segment.updateMany({ eventId: ev!._id, lifecycleStatus: "upcoming" }, { $set: { lifecycleStatus: "registrationOpen" } });
    console.log("dev: registration opened for the event and every upcoming segment");
  }
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await mongoose.disconnect();
  process.exit(1);
});
