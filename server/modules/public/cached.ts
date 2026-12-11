import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { PUBLIC_CACHE_TAG } from "@/server/config/constants";
import { connectDb } from "@/server/database/connection";
import { publicEvent, publicSpeakers, publicSponsors, registrationStatus } from "./public.service";
import { getPublishedSegment, listPublishedSegments, listVenues } from "@/server/modules/segment/segment.service";
import { listPublishedSchedule } from "@/server/modules/schedule/schedule.service";

const loaders = {
  event: publicEvent,
  "registration-status": registrationStatus,
  segments: listPublishedSegments,
  segment: (slug?: string) => getPublishedSegment(slug!),
  schedule: listPublishedSchedule,
  venues: listVenues,
  speakers: publicSpeakers,
  sponsors: publicSponsors,
};
export type PublicResource = keyof typeof loaders;

/**
 * Server-side cache for public, non-personal data, keyed by (resource, arg). Values are JSON
 * round-tripped so only plain data is cached. Call `invalidatePublicContent()` after publishing.
 */
export async function cachedPublic(resource: PublicResource, arg?: string): Promise<unknown> {
  "use cache";
  cacheTag(PUBLIC_CACHE_TAG);
  cacheLife("minutes");
  await connectDb();
  return JSON.parse(JSON.stringify(await loaders[resource](arg)));
}

export const invalidatePublicContent = () => revalidateTag(PUBLIC_CACHE_TAG, { expire: 0 });

/** Browsers may reuse public responses briefly; the server cache is the one that gets invalidated. */
export const PUBLIC_CACHE_CONTROL = "public, max-age=30, stale-while-revalidate=120";
