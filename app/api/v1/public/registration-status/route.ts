import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

/** Whether registration is open, and its window. */
export const GET = route(() => cachedPublic("registration-status"), { cacheControl: PUBLIC_CACHE_CONTROL });
