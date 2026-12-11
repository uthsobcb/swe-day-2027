import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Published segments (same data as /public/segments). */
export const GET = route(() => cachedPublic("segments"), { cacheControl: PUBLIC_CACHE_CONTROL });
