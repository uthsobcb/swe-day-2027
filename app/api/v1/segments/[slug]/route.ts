import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

/** Accepts a slug or an id. */
export const GET = route<{ slug: string }>(
  async (c) => {
    if (!/^[a-z0-9-]{2,60}$|^[a-f\d]{24}$/i.test(c.params.slug)) throw notFound("Segment");
    return cachedPublic("segment", c.params.slug);
  },
  { cacheControl: PUBLIC_CACHE_CONTROL },
);
