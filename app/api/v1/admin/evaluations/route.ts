import { z } from "zod";
import { listEvaluationsAdmin } from "@/server/modules/judging/judging.service";
import { route } from "@/server/utils/response";

/** ?submissionId=… Every live evaluation of that submission, with revision history. */
export const GET = route(async (c) => listEvaluationsAdmin(await c.actor(), c.query(z.object({ submissionId: z.string() })).submissionId));
