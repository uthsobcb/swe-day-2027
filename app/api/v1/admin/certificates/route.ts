import { listCertificatesAdmin } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";

/** All certificates with the participant's name (certificate.issue or certificate.revoke). */
export const GET = route(async (c) => listCertificatesAdmin(await c.actor()));
