import { listCertificatesAdmin } from "@/server/modules/certificate/certificate.service";
import { route } from "@/server/utils/response";

export const GET = route(async (c) => listCertificatesAdmin(await c.actor()));
