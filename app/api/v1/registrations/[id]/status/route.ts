import { currentEvent } from "@/server/modules/event/event.service";
import { loadRegistrationFor } from "@/server/modules/registration/access";
import { confirmationBlockers } from "@/server/modules/registration/registration.service";
import { route } from "@/server/utils/response";

/** Status of the caller's registration (owner, or registration.read). */
export const GET = route<{ id: string }>(async (c) => {
  const { reg } = await loadRegistrationFor(await c.actor(), c.params.id);
  return {
    registrationStatus: reg.registrationStatus,
    paymentStatus: reg.paymentStatus,
    verificationStatus: reg.verificationStatus,
    correctionReason: reg.correctionReason,
    waitingFor: reg.registrationStatus === "pending" ? await confirmationBlockers(reg._id, await currentEvent()) : [],
  };
});
