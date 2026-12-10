import type { Metadata } from "next";
import { AuditLogsView } from "./view";

export const metadata: Metadata = { title: "Audit logs" };
export default function Page() {
  return <AuditLogsView />;
}
