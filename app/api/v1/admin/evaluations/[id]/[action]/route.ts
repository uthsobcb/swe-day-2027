import { reopenEvaluation, voidEvaluation } from "@/server/modules/judging/judging.service";
import { reasonSchema } from "@/server/modules/judging/judging.schemas";
import { notFound } from "@/server/utils/errors";
import { route } from "@/server/utils/response";

/** POST /admin/evaluations/:id/{reopen|void} with { reason }. */
export const POST = route<{ id: string; action: string }>(async (c) => {
  const fn = { reopen: reopenEvaluation, void: voidEvaluation }[c.params.action];
  if (!fn) throw notFound("Action");
  await fn(await c.actor(), c.params.id, (await c.body(reasonSchema)).reason, c.requestId);
  return { ok: true };
});
