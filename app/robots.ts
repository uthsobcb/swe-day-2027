import type { MetadataRoute } from "next";
import { event } from "@/config/event";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/portal", "/admin", "/judge", "/login", "/verify-email", "/forgot-password", "/reset-password", "/activate", "/session-expired"] }, sitemap: `${event.siteUrl}/sitemap.xml` };
}
