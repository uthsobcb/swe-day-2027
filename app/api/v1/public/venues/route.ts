import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Venues. */
export const GET = route(() => cachedPublic("venues"), { cacheControl: PUBLIC_CACHE_CONTROL });
