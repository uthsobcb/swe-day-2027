import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** The published schedule. */
export const GET = route(() => cachedPublic("schedule"), { cacheControl: PUBLIC_CACHE_CONTROL });
