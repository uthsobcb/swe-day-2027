import { verifyCertificate } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";

/** Confirms an issued certificate with the minimum details. Revoked ones report valid: false. */
export const GET = route<{ token: string }>(async (c) => verifyCertificate(c.params.token), { cacheControl: "no-store" });
