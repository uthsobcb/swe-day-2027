"use client";

import { DEMO_MODE } from "@/lib/demo-mode";
import { QRCodeSVG } from "qrcode.react";
import { Ban, Clock, Lock, ShieldAlert, CheckCircle2 } from "lucide-react";
import type { Participant, Ticket as TicketT, TicketStatus } from "@/types/platform";
import { Avatar, labelFor } from "@/components/ui/app-kit";
import { Logo } from "@/components/ui/primitives";
import { event } from "@/config/event";
import { cn, fmtEventDate } from "@/lib/accent";
import { fmtDate } from "@/lib/platform-utils";

/** What the QR carries: an opaque demo credential. NEVER name, phone, email or student ID. */
export const qrPayload = (t: TicketT) => `SWE27:${t.credential}`;

const stateUi: Record<TicketStatus, { band: string; icon: typeof Clock; headline: string; note: string; scannable: boolean }> = {
  registration_pending: { band: "bg-yellow", icon: Clock, headline: "Registration pending", note: "Organizers are reviewing your registration. Your QR code appears once you're confirmed.", scannable: false },
  payment_pending: { band: "bg-yellow", icon: Clock, headline: "Payment pending", note: "Your ticket activates after payment is verified.", scannable: false },
  verification_pending: { band: "bg-yellow", icon: Clock, headline: "Verification pending", note: "We need a correction or verification before issuing your pass.", scannable: false },
  valid: { band: "bg-lime", icon: CheckCircle2, headline: "Confirmed", note: "Show this QR code at the entry checkpoint.", scannable: true },
  checked_in: { band: "bg-ink text-paper", icon: CheckCircle2, headline: "Checked in", note: "Enjoy SWE-DAY! Keep this ticket for lunch, T-shirt and concert checkpoints.", scannable: true },
  suspended: { band: "bg-coral", icon: ShieldAlert, headline: "Suspended", note: "This ticket can't be used right now. Contact the registration desk.", scannable: false },
  cancelled: { band: "bg-coral", icon: Ban, headline: "Cancelled", note: "This ticket was cancelled and won't admit entry.", scannable: false },
};
export const ticketStateUi = stateUi;

export function Ticket({ ticket, participant, photo, segments = [], className }: { ticket: TicketT; participant: Participant; photo?: string | null; segments?: string[]; className?: string }) {
  const ui = stateUi[ticket.status];
  const Icon = ui.icon;
  return (
    <article
      aria-label={`SWE-DAY 2027 e-ticket, status ${labelFor(ticket.status)}`}
      className={cn("print-ticket relative mx-auto w-full max-w-[420px] overflow-hidden rounded-[28px] border-2 border-ink bg-white shadow-[var(--shadow-hard)] print:shadow-none", className)}
    >
      {/* Demo watermark: demo tickets are never valid for entry */}
      {DEMO_MODE && <div aria-hidden className="pointer-events-none absolute -inset-1/2 z-10 flex rotate-[-24deg] flex-col items-center justify-center gap-7 select-none">
        {Array.from({ length: 14 }, (_, i) => (
          <p key={i} className="font-display text-xl font-bold tracking-widest whitespace-nowrap text-ink/[0.10]" style={{ translate: `${(i % 2) * 60}px 0` }}>
            DEMO · NOT VALID FOR ENTRY · DEMO · NOT VALID FOR ENTRY · DEMO
          </p>
        ))}
      </div>}

      <header className="relative bg-blue px-6 pt-5 pb-6 text-paper">
        <div className="flex items-center justify-between">
          <div className="rounded-xl bg-paper px-2 py-1"><Logo className="w-16" /></div>
          <span className="rounded-full border border-paper/40 px-2.5 py-1 font-mono text-[10px] tracking-widest uppercase">{DEMO_MODE ? "E-ticket · Demo" : "E-ticket"}</span>
        </div>
        <p className="font-display mt-5 text-4xl leading-none font-bold tracking-tight">SWE-DAY<span className="text-yellow"> 2027</span></p>
        <p className="mt-1 text-sm text-paper/80">{event.organizer.department} · DIU</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-[10px] font-bold tracking-widest text-paper/60 uppercase">Date</p><p className="font-semibold">{event.date ? fmtEventDate(event.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "TBA"}</p></div>
          <div><p className="text-[10px] font-bold tracking-widest text-paper/60 uppercase">Venue</p><p className="font-semibold">{event.venue?.name ?? "DIU campus (TBA)"}</p></div>
        </div>
      </header>

      <div className={cn("flex items-center gap-2 px-6 py-2.5 text-sm font-bold", ui.band)} role="status">
        <Icon className="size-4" aria-hidden /> {ui.headline}
      </div>

      <div className="relative px-6 pt-5">
        <div className="flex items-center gap-4">
          <Avatar name={participant.fullName} src={photo} size={64} />
          <div className="min-w-0">
            <p className="font-display truncate text-xl leading-tight font-bold">{participant.fullName}</p>
            <p className="text-sm text-ink/65">{participant.category}{participant.batch !== "—" ? ` · ${participant.batch}` : ""}</p>
            <p className="truncate text-xs text-ink/55">{participant.department}</p>
          </div>
        </div>
        {segments.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Registered segments">
            {segments.map((s) => <li key={s} className="rounded-full border border-ink/15 bg-paper px-2.5 py-0.5 text-xs font-semibold">{s}</li>)}
          </ul>
        )}
      </div>

      {/* perforation */}
      <div aria-hidden className="relative my-5 flex items-center">
        <span className="absolute -left-3 size-6 rounded-full border-2 border-ink bg-paper" />
        <span className="mx-5 w-full border-t-2 border-dashed border-ink/25" />
        <span className="absolute -right-3 size-6 rounded-full border-2 border-ink bg-paper" />
      </div>

      <div className="relative grid grid-cols-[auto_1fr] items-center gap-5 px-6 pb-6">
        <div className="relative grid size-[132px] place-items-center rounded-2xl border border-ink/15 bg-white p-2">
          {ui.scannable && !DEMO_MODE && ticket.credential.length < 40 ? (
            <span className="px-2 text-center text-[11px] font-bold leading-tight">QR shown to the participant only</span>
          ) : ui.scannable ? (
            <QRCodeSVG value={qrPayload(ticket)} size={116} level="M" marginSize={0} title={DEMO_MODE ? "Ticket QR code (demo credential only)" : "Ticket QR code"} />
          ) : (
            <>
              <div aria-hidden className="grid size-full grid-cols-6 gap-0.5 opacity-15 blur-[2px]">
                {Array.from({ length: 36 }, (_, i) => <span key={i} className={(i * 7) % 3 ? "bg-ink" : ""} />)}
              </div>
              <div className="absolute inset-0 grid place-items-center text-center">
                <span className="flex flex-col items-center gap-1 px-2 text-[11px] font-bold leading-tight"><Lock className="size-5" aria-hidden />No entry QR</span>
              </div>
            </>
          )}
        </div>
        <dl className="space-y-2 text-sm">
          <div><dt className="text-[10px] font-bold tracking-widest text-ink/50 uppercase">Pass no.</dt><dd className="font-mono font-semibold">{ticket.passNo}</dd></div>
          <div><dt className="text-[10px] font-bold tracking-widest text-ink/50 uppercase">Registration</dt><dd className="font-mono">{participant.ref}</dd></div>
          <div><dt className="text-[10px] font-bold tracking-widest text-ink/50 uppercase">Issued</dt><dd>{ticket.issuedAt ? `${fmtDate(ticket.issuedAt)} · v${ticket.version}` : "Not issued"}</dd></div>
        </dl>
      </div>

      <footer className="relative border-t border-ink/10 bg-paper px-6 py-3 text-xs text-ink/65">
        <p>{ui.note}</p>
        {DEMO_MODE && <p className="mt-1 font-bold text-ink">DEMO TICKET · NOT VALID FOR ENTRY</p>}
      </footer>
    </article>
  );
}
