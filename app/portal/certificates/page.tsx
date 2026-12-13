"use client";

import { useState } from "react";
import { Award, Download, Eye, Printer } from "lucide-react";
import type { Certificate, Participant } from "@/types/platform";
import { api } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, DemoBanner, EmptyState, PageHeader, StatusPill } from "@/components/ui/app-kit";
import { Logo } from "@/components/ui/primitives";
import { event } from "@/config/event";
import { cn, fmtEventDate } from "@/lib/accent";
import { fmtDate } from "@/lib/platform-utils";
import { DEMO_MODE } from "@/lib/demo-mode";

const statusCopy: Record<Certificate["status"], string> = {
  eligible: "You're eligible. Awaiting organizer approval.",
  approved: "Approved. It will be issued after the event.",
  issued: "Issued. You can download it.",
  revoked: "Revoked by organizers.",
};

export default function CertificatesPage() {
  const { participant } = useSession();
  const pid = participant?.id ?? "";
  const q = useServiceQuery(() => api.getCertificates(pid), [pid]);
  const [sel, setSel] = useState<string | null>(null);

  return (
    <>
      <PageHeader eyebrow="Certificates" title="Proof you were there" description={DEMO_MODE ? "Certificates are issued only after organizers approve them. Previews are samples." : "Certificates are issued only after organizers approve them. Download the PDF of an issued certificate; it carries a verification link."} />
      <DemoBanner className="mb-5">Demo: no certificate here is a real issued document. Previews carry a SAMPLE watermark.</DemoBanner>
      <Async q={q} empty={(d) => d.length === 0 && <EmptyState icon={<Award className="size-5" />} title="No certificates yet">Participation certificates become available after the event.</EmptyState>}>
        {(list) => {
          const current = list.find((c) => c.id === sel) ?? list[0];
          return (
            <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
              <ul className="space-y-3">
                {list.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => setSel(c.id)} aria-pressed={current.id === c.id} className={cn("w-full rounded-2xl border bg-white p-4 text-left", current.id === c.id ? "border-ink shadow-[var(--shadow-hard-sm)]" : "border-ink/10 hover:border-ink/40")}>
                      <span className="flex items-start justify-between gap-2"><span className="font-semibold">{c.title}</span><StatusPill status={c.status} /></span>
                      <span className="mt-1 block text-sm text-ink/60">{statusCopy[c.status]}</span>
                      <span className="mt-1 block font-mono text-xs text-ink/45">{c.ref}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold"><Eye className="size-4" aria-hidden /> Preview</p>
                  <span className="ml-auto flex gap-2">
                    {current.status === "issued" ? (
                      <>
                        <Button size="sm" icon={<Download className="size-4" />} onClick={() => (DEMO_MODE ? window.print() : window.open(`/api/v1/certificates/${current.id}/pdf`, "_blank", "noopener"))}>Download PDF</Button>
                        <Button size="sm" variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print</Button>
                      </>
                    ) : <Button size="sm" disabled icon={<Download className="size-4" />}>Download available after issuance</Button>}
                  </span>
                </div>
                {participant && <CertificateArt cert={current} participant={participant} />}
              </div>
            </div>
          );
        }}
      </Async>
    </>
  );
}

function CertificateArt({ cert, participant }: { cert: Certificate; participant: Participant }) {
  const issued = cert.status === "issued";
  return (
    <div className="overflow-x-auto">
      <article aria-label={`${cert.title} preview`} className={cn("relative mx-auto aspect-[1.414] w-full min-w-[560px] overflow-hidden rounded-xl border-2 border-ink bg-white", issued && "print-ticket")}>
        <div aria-hidden className="absolute inset-3 rounded-lg border-2 border-blue" />
        <div aria-hidden className="absolute inset-y-0 left-0 w-6 bg-yellow" />
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <p className="font-display rotate-[-22deg] text-center text-4xl leading-tight font-bold whitespace-pre-line text-coral/35 select-none sm:text-5xl">{issued ? (DEMO_MODE ? "DEMO" : "") : "SAMPLE — NOT AN\nISSUED CERTIFICATE"}</p>
        </div>
        <div className="relative flex h-full flex-col items-center justify-center px-14 text-center">
          <Logo className="w-24" />
          <p className="mono-label mt-4 text-blue">SWE-DAY 2027 · {event.organizer.department}</p>
          <h2 className="font-display mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{cert.title}</h2>
          <p className="mt-4 text-sm text-ink/60">This certifies that</p>
          <p className="font-display mt-1 border-b-2 border-ink px-6 pb-1 text-3xl font-bold">{participant.fullName}</p>
          <p className="mt-3 max-w-md text-sm text-ink/65">took part in SWE-DAY 2027 at Daffodil International University on {event.date ? fmtEventDate(event.date) : "the event day"}.</p>
          <div className="mt-6 flex w-full max-w-md justify-between text-xs text-ink/55">
            <span>Ref <span className="font-mono">{cert.ref}</span></span>
            <span>{cert.issuedAt ? `Issued ${fmtDate(cert.issuedAt)}` : "Not issued"}</span>
          </div>
        </div>
      </article>
    </div>
  );
}
