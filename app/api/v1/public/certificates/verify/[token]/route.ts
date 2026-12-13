import { clientIp } from "@/server/security/request";
import { verifyCertificate } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";
import { enforce, LIMITS } from "@/server/security/rate-limit";

/** Confirms an issued certificate with the minimum details. Revoked ones report valid: false. */
export const GET = route<{ token: string }>(
  async (c) => {
    await enforce(LIMITS.certificateVerify, clientIp(c.req));
    return verifyCertificate(c.params.token);
  },
  { cacheControl: "no-store" },
);
