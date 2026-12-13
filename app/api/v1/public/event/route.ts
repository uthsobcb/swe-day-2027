import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Public event details (no unconfirmed facts). */
export const GET = route(() => cachedPublic("event"), { cacheControl: PUBLIC_CACHE_CONTROL });
