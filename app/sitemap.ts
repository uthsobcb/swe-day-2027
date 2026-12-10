import type { MetadataRoute } from "next";
import { event } from "@/config/event";
import { segments } from "@/config/segments";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/about", "/segments", "/schedule", "/guests", "/gallery", "/sponsors", "/register", "/privacy", "/terms"];
  return [...pages, ...segments.map((s) => `/segments/${s.slug}`)].map((p) => ({ url: `${event.siteUrl}${p}`, changeFrequency: "weekly", priority: p === "" ? 1 : 0.7 }));
}
