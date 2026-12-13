"use client";

import { DEMO_MODE } from "@/lib/demo-mode";
import { useEffect, useRef, useState } from "react";
import { Copy, Download, Eye, Maximize2, Minimize2, Printer, QrCode, ShieldCheck } from "lucide-react";
import { api } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { useDemoStore } from "@/stores/demo-store";
import { Button, Card, CardHeader, DemoBanner, EmptyState, ErrorState, Notice, PageHeader, Skeleton, StatusPill, labelFor } from "@/components/ui/app-kit";
import { Ticket, ticketStateUi } from "@/components/tickets/Ticket";
import { toast } from "@/components/ui/toast";
import { PhotoPicker } from "./PhotoCropper";
import { fmtDateTime } from "@/lib/platform-utils";
import { cn } from "@/lib/accent";
import type { TicketStatus } from "@/types/platform";

const STATES = Object.keys(ticketStateUi) as TicketStatus[];

export function TicketPage() {
  const { participant: p, user } = useSession();
  const ticket = useServiceQuery(() => (p ? api.getParticipantTicket(p.id) : Promise.reject(new Error("No participant profile"))), [p?.id]);
  const segs = useServiceQuery(() => (p ? api.getParticipantSegments(p.id) : Promise.resolve([])), [p?.id]);
  const photo = useDemoStore((s) => (p ? s.ephemeral.photos[p.id] : undefined)) ?? user?.image;
  const [preview, setPreview] = useState<TicketStatus | null>(null);
  const [full, setFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  if (!p) return <EmptyState title="No ticket">This account isn&apos;t linked to a participant registration.</EmptyState>;
  if (ticket.error && !ticket.data) return <ErrorState error={ticket.error} onRetry={ticket.reload} title="Couldn't load your ticket" />;

  const t = ticket.data;
  const shown = t && preview ? { ...t, status: preview } : t;
  const segNames = segs.data?.filter((s) => s.registration.status !== "interested").map((s) => s.short) ?? [];
  const setPhoto = (d: string | null) =>
    useDemoStore.setState((s) => {
      const photos = { ...s.ephemeral.photos };
      if (d) photos[p.id] = d;
      else delete photos[p.id];
      return { ephemeral: { ...s.ephemeral, photos } };
    });

  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.current?.requestFullscreen();
    } catch {
      toast("Fullscreen isn't available in this browser.", "error");
    }
  };
  const copy = async () => {
    if (!t) return;
    try {
      await navigator.clipboard.writeText(t.passNo);
      toast(`Copied ${t.passNo}`, "success");
    } catch {
      toast("Couldn't access the clipboard. Select the pass number manually.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="My ticket"
        title="Your e-ticket"
        description="Show the QR code at each checkpoint on the day: entry, lunch, T-shirt and concert."
        actions={
          <>
            {DEMO_MODE
              ? <Button variant="secondary" size="sm" icon={<Download className="size-4" />} onClick={() => window.print()} disabled={!t}>Download PDF (print → Save as PDF)</Button>
              : <Button variant="secondary" size="sm" icon={<Download className="size-4" />} onClick={() => window.open("/api/v1/tickets/me/pdf", "_self")} disabled={t?.status !== "valid" && t?.status !== "checked_in"}>Download PDF</Button>}
            <Button variant="secondary" size="sm" icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!t}>Print</Button>
            <Button variant="secondary" size="sm" icon={<Maximize2 className="size-4" />} onClick={fullscreen} disabled={!t}>Fullscreen</Button>
            <Button variant="secondary" size="sm" icon={<Copy className="size-4" />} onClick={copy} disabled={!t}>Copy reference</Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          <div
            ref={stage}
            className={cn("flex flex-col items-center justify-center", full ? "min-h-svh bg-white p-6" : "rounded-[32px] bg-ice/60 px-3 py-8 sm:px-8")}
          >
            {shown ? (
              <Ticket ticket={shown} participant={p} photo={photo} segments={segNames} className={full ? "max-w-[480px]" : undefined} />
            ) : (
              <Skeleton className="h-[640px] w-full max-w-[420px] rounded-[28px]" />
            )}
            {full && (
              <Button variant="secondary" className="mt-6" icon={<Minimize2 className="size-4" />} onClick={fullscreen}>Exit fullscreen</Button>
            )}
          </div>
          {preview && (
            <Notice tone="warning" className="mt-4" title={`Previewing “${labelFor(preview)}”`} action={<Button size="sm" variant="secondary" onClick={() => setPreview(null)}>Show my real ticket</Button>}>
              This is a visual preview only. Your actual ticket status is <strong>{t ? labelFor(t.status) : "…"}</strong> and nothing was changed.
            </Notice>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Status" />
            <div className="space-y-3 p-5 text-sm">
              {t ? (
                <>
                  <StatusPill status={t.status} />
                  <p className="text-ink/70">{ticketStateUi[t.status].note}</p>
                  <dl className="grid grid-cols-2 gap-2 pt-2">
                    <div><dt className="text-xs text-ink/50">Pass</dt><dd className="font-mono font-semibold">{t.passNo}</dd></div>
                    <div><dt className="text-xs text-ink/50">Version</dt><dd>v{t.version}</dd></div>
                  </dl>
                  {t.version > 1 && <p className="rounded-xl bg-yellow/40 px-3 py-2 text-xs">This ticket was reissued. Older copies and screenshots no longer work.</p>}
                  {t.history.length > 0 && (
                    <details className="pt-1">
                      <summary className="cursor-pointer text-xs font-semibold text-blue">Status history</summary>
                      <ul className="mt-2 space-y-1.5 text-xs text-ink/65">
                        {[...t.history].reverse().map((h, i) => <li key={i}>{fmtDateTime(h.at)} · <strong>{labelFor(h.to)}</strong>{h.reason ? ` · ${h.reason}` : ""}</li>)}
                      </ul>
                    </details>
                  )}
                </>
              ) : <Skeleton className="h-24" />}
            </div>
          </Card>

          <Card>
            <CardHeader title="Ticket photo" description="Optional. Helps volunteers recognise you." />
            <div className="p-5"><PhotoPicker name={p.fullName} value={photo} onChange={(d) => { setPhoto(d); toast(d ? "Photo added to your ticket (this session only)" : "Photo removed", "success"); }} /></div>
          </Card>

          {DEMO_MODE && <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Eye className="size-4" /> Preview other states</span>} description="Demo preview. See how each ticket state looks. Does not change your ticket." />
            <div className="flex flex-wrap gap-1.5 p-4" role="radiogroup" aria-label="Preview ticket state">
              <button role="radio" aria-checked={!preview} onClick={() => setPreview(null)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", !preview ? "border-ink bg-ink text-paper" : "border-ink/20 hover:border-ink")}>My real ticket</button>
              {STATES.map((s) => (
                <button key={s} role="radio" aria-checked={preview === s} onClick={() => setPreview(s)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", preview === s ? "border-ink bg-yellow" : "border-ink/20 hover:border-ink")}>{labelFor(s)}</button>
              ))}
            </div>
          </Card>}

          <Notice tone="info" title={<span className="flex items-center gap-2"><QrCode className="size-4" /> What&apos;s in the QR code?</span>}>
            Only an opaque {DEMO_MODE ? "demo " : ""}credential (a random code). No name, phone, email or student ID. Volunteers look the code up to verify you. Pending, suspended or cancelled tickets show no QR code.
          </Notice>
          {DEMO_MODE && <Notice tone="warning" title={<span className="flex items-center gap-2"><ShieldCheck className="size-4" /> Development ticket</span>}>
            Every ticket in this demo carries a DEMO · NOT VALID FOR ENTRY watermark. It will not admit anyone.
          </Notice>}
          <DemoBanner />
        </div>
      </div>
    </div>
  );
}
