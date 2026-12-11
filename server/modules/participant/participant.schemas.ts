import { z } from "zod";
import { participantProfile } from "@/server/modules/auth/auth.schemas";

/** Every profile field is optional on update; unknown fields (status, userId, reference…) are rejected. */
export const participantProfileUpdate = participantProfile.partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type ParticipantProfileUpdate = z.infer<typeof participantProfileUpdate>;
