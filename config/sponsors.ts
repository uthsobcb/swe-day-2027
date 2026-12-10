import type { GalleryItem, Sponsor, SponsorTier } from "@/types";

export const sponsorTiers: SponsorTier[] = [
  "Title Sponsor",
  "Platinum Sponsors",
  "Gold Sponsors",
  "Silver Sponsors",
  "Technology Partners",
  "Media Partners",
  "Community Partners",
];

/** Only confirmed sponsors. Empty tiers are hidden automatically. */
export const sponsors: Sponsor[] = [];

/** Official event photographs. Empty = designed placeholder frames (clearly labelled, never presented as real photos). */
export const gallery: GalleryItem[] = [];
