import { cachedPublic, PUBLIC_CACHE_CONTROL } from "@/server/modules/public/cached";
import { route } from "@/server/utils/response";

export const GET = route(() => cachedPublic("sponsors"), { cacheControl: PUBLIC_CACHE_CONTROL });
