import { publicResults } from "@/server/modules/judging/results.service";
import { route } from "@/server/utils/response";

/** Published rankings only (?segment=slug for one). Never draft or per-judge data. */
export const GET = route(async (c) => publicResults(c.url.searchParams.get("segment") ?? undefined), { cacheControl: "public, max-age=30" });
