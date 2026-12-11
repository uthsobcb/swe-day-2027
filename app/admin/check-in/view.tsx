"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, CameraOff, CheckCircle2, Clock, Keyboard, Loader2, RotateCcw, Search, ShieldX, WifiOff, XCircle, Lightbulb } from "lucide-react";
import type { CheckpointId } from "@/types/platform";
import { api, ServiceError, type VerifyOutcome } from "@/services";
import { useServiceQuery, useSession } from "@/hooks/use-service";
import { Avatar, Button, Card, CardHeader, Chip, DemoBanner, PermissionDenied, StatusPill, Tabs, inputCls } from "@/components/ui/app-kit";
import { checkpoints } from "@/config/demo";
import { DEMO_MODE } from "@/lib/demo-mode";
import { cn } from "@/lib/accent";
import { fmtDateTime, fmtTimeOnly } from "@/lib/platform-utils";

type Result =
  | { kind: "idle" }
  | { kind: "checking"; input: string }
  | (VerifyOutcome & { input: string })
  | { kind: "admitted"; input: string; name: string; at: string }
  | { kind: "network"; input: string; during: "verify" | "admit" }
  | { kind: "error"; input: string; message: string };

type Scan = { id: number; at: string; input: string; label: string; tone: "ok" | "warn" | "bad" };

// Minimal typing for the native BarcodeDetector (Chromium/Android). No polyfill: manual entry is the fallback.
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window { BarcodeDetector?: new (opts: { formats: string[] }) => Detector }
}

const vibrate = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };

export function CheckInView() {
  const { can, user } = useSession();
  const [cp, setCp] = useState<CheckpointId>("main");
  const [mode, setMode] = useState<"camera" | "manual" | "search">("manual");
  const [result, setResult] = useState<Result>({ kind: "idle" });
  const [scans, setScans] = useState<Scan[]>([]);
  const [announce, setAnnounce] = useState("");
  const [manual, setManual] = useState("");
  const [query, setQuery] = useState("");
  const scanId = useRef(0);

  const log = (input: string, label: string, tone: Scan["tone"]) => setScans((s) => [{ id: ++scanId.current, at: new Date().toISOString(), input, label, tone }, ...s].slice(0, 25));

  const verify = useCallback(async (raw: string) => {
    const input = raw.trim();
    if (!input) return;
    setResult({ kind: "checking", input });
    setAnnounce("Checking ticket…");
    try {
      const o = await api.verifyTicket(input, cp);
      setResult({ ...o, input });
      const msg: Record<VerifyOutcome["kind"], [string, Scan["tone"]]> = {
        valid: ["Valid ticket. Ready to admit.", "ok"],
        already: ["Already checked in at this checkpoint.", "warn"],
        pending: ["Ticket pending. Do not admit.", "warn"],
        blocked: ["Blocked. Do not admit.", "bad"],
        invalid: ["Invalid ticket. Do not admit.", "bad"],
        unverified: ["Could not verify. Do not admit.", "bad"],
      };
      const [text, tone] = msg[o.kind];
      const who = "participant" in o ? `${o.participant.fullName}: ` : "";
      setAnnounce(who + text);
      log(input, who + text, tone);
      vibrate(tone === "ok" ? 60 : tone === "warn" ? [80, 60, 80] : [200, 80, 200]);
    } catch (e) {
      if (e instanceof ServiceError && e.code === "network") {
        setResult({ kind: "network", input, during: "verify" });
        setAnnounce("Network unavailable. Could not verify. Do not admit.");
        log(input, "Network unavailable: not verified", "bad");
      } else {
        setResult({ kind: "error", input, message: (e as Error).message });
        setAnnounce((e as Error).message);
        log(input, (e as Error).message, "bad");
      }
      vibrate([200, 80, 200]);
    }
  }, [cp]);

  const admit = async (ticketId: string, name: string, input: string) => {
    setResult({ kind: "checking", input });
    try {
      const ci = await api.checkInParticipant(ticketId, cp);
      setResult({ kind: "admitted", input, name, at: ci.at });
      setAnnounce(`${name} checked in.`);
      log(input, `${name}: checked in`, "ok");
      vibrate([40, 40, 40]);
    } catch (e) {
      if (e instanceof ServiceError && e.code === "network") {
        setResult({ kind: "network", input, during: "admit" });
        setAnnounce("Network unavailable. Check-in was NOT recorded.");
      } else setResult({ kind: "error", input, message: (e as Error).message });
      log(input, "Check-in failed", "bad");
      vibrate([200, 80, 200]);
    }
  };

  if (user && !can("tickets.verify") && user.role !== "super_admin") return <PermissionDenied>Ticket verification needs the “tickets.verify” permission.</PermissionDenied>;
  const checkpoint = checkpoints.find((c) => c.id === cp)!;

  return (
    <div className="mx-auto max-w-3xl">
      <div aria-live="assertive" className="sr-only">{announce}</div>
      <header className="mb-4">
        <p className="mono-label text-blue">Check-in · {checkpoint.location}</p>
        <h1 className="font-display mt-1 text-3xl font-bold">Scan tickets</h1>
      </header>
      <DemoBanner className="mb-4">Rehearsal scanner. Demo tickets are NOT VALID FOR ENTRY. Only an explicit green result means “admit”.</DemoBanner>

      <fieldset className="mb-4">
        <legend className="mb-2 text-sm font-semibold">Checkpoint</legend>
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {checkpoints.map((c) => (
            <button key={c.id} onClick={() => { setCp(c.id); setResult({ kind: "idle" }); }} aria-pressed={cp === c.id} className={cn("shrink-0 rounded-full border px-3.5 py-2 text-sm font-semibold", cp === c.id ? "border-ink bg-ink text-paper" : "border-ink/20 bg-white hover:border-ink/50")}>
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <ResultCard result={result} checkpoint={checkpoint.label} onAdmit={admit} onRetry={() => result.kind !== "idle" && verify(result.input)} onReset={() => setResult({ kind: "idle" })} />

      <Card className="mt-4">
        <Tabs
          label="Scan method"
          className="px-3"
          value={mode}
          onChange={setMode}
          tabs={[
            { id: "manual", label: <span className="flex items-center gap-1.5"><Keyboard className="size-4" /> Manual</span> },
            { id: "camera", label: <span className="flex items-center gap-1.5"><Camera className="size-4" /> Camera</span> },
            { id: "search", label: <span className="flex items-center gap-1.5"><Search className="size-4" /> Find person</span> },
          ]}
        />
        <div className="p-4">
          {mode === "manual" && (
            <form onSubmit={(e: FormEvent) => { e.preventDefault(); void verify(manual); setManual(""); }} className="flex gap-2">
              <label htmlFor="manual-code" className="sr-only">Ticket code, pass number or registration reference</label>
              <input id="manual-code" autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} className={cn(inputCls, "h-12 font-mono text-base")} placeholder="DEMO-XXXXXXXX, SWE27-P-0001…" value={manual} onChange={(e) => setManual(e.target.value)} />
              <Button type="submit" size="lg" disabled={!manual.trim() || result.kind === "checking"}>Verify</Button>
            </form>
          )}
          {mode === "camera" && <CameraScanner paused={result.kind !== "idle"} onCode={(c) => void verify(c)} />}
          {mode === "search" && <PersonSearch query={query} setQuery={setQuery} onPick={(passNo) => void verify(passNo)} />}
        </div>
      </Card>

      {DEMO_MODE && <DemoHints onUse={(c) => void verify(c)} />}

      <Card className="mt-4">
        <CardHeader title="Recent scans on this device" description="Kept for this session only" />
        {scans.length ? (
          <ul className="divide-y divide-ink/5">
            {scans.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className={cn("size-2.5 shrink-0 rounded-full", s.tone === "ok" ? "bg-[#4caf50]" : s.tone === "warn" ? "bg-yellow" : "bg-coral")} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{s.label}</span>
                <span className="font-mono text-xs text-ink/45">{fmtTimeOnly(s.at)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="px-5 py-6 text-sm text-ink/55">No scans yet.</p>}
      </Card>
    </div>
  );
}

function ResultCard({ result, checkpoint, onAdmit, onRetry, onReset }: { result: Result; checkpoint: string; onAdmit: (ticketId: string, name: string, input: string) => void; onRetry: () => void; onReset: () => void }) {
  const segs = useServiceQuery(() => ("participant" in result ? api.getParticipantSegments(result.participant.id) : Promise.resolve([])), ["participant" in result ? result.participant.id : null]);

  if (result.kind === "idle")
    return (
      <div className="grid min-h-40 place-items-center rounded-3xl border-2 border-dashed border-ink/20 bg-white p-6 text-center text-ink/55">
        <p><span className="font-display block text-xl font-bold text-ink">Ready to scan</span>{checkpoint}</p>
      </div>
    );
  if (result.kind === "checking")
    return <div className="grid min-h-40 place-items-center rounded-3xl border-2 border-ink/20 bg-white" role="status"><Loader2 className="size-8 animate-spin text-blue" aria-label="Checking" /></div>;

  const person = "participant" in result ? result.participant : null;
  const cfg = {
    valid: { bg: "bg-lime", icon: CheckCircle2, head: "VALID", sub: "Admit after visual check" },
    admitted: { bg: "bg-lime", icon: CheckCircle2, head: "CHECKED IN", sub: "Recorded. Admit." },
    already: { bg: "bg-yellow", icon: Clock, head: "ALREADY CHECKED IN", sub: "Possible duplicate. Ask for ID before re-admitting." },
    pending: { bg: "bg-yellow", icon: Clock, head: "PENDING — DO NOT ADMIT", sub: "Registration or payment not confirmed. Send to the help desk." },
    blocked: { bg: "bg-coral", icon: ShieldX, head: "BLOCKED — DO NOT ADMIT", sub: "" },
    invalid: { bg: "bg-coral", icon: XCircle, head: "INVALID — DO NOT ADMIT", sub: "" },
    unverified: { bg: "bg-ink/15", icon: WifiOff, head: "COULD NOT VERIFY — DO NOT ADMIT", sub: "" },
    network: { bg: "bg-ink/15", icon: WifiOff, head: "NETWORK UNAVAILABLE — DO NOT ADMIT", sub: result.kind === "network" && result.during === "admit" ? "The check-in was NOT recorded. Retry when online." : "The ticket could not be verified. Retry, or use the help desk." },
    error: { bg: "bg-coral", icon: XCircle, head: "ERROR — DO NOT ADMIT", sub: "" },
  }[result.kind];
  const reason = result.kind === "blocked" || result.kind === "invalid" || result.kind === "unverified" ? result.reason : result.kind === "error" ? result.message : null;

  return (
    <div className={cn("enter-fade overflow-hidden rounded-3xl border-2 border-ink shadow-[var(--shadow-hard)]", cfg.bg)} role="alert">
      <div className="flex items-center gap-3 px-5 pt-5">
        <cfg.icon className="size-9 shrink-0" aria-hidden />
        <div>
          <p className="font-display text-2xl leading-tight font-bold sm:text-3xl">{cfg.head}</p>
          {(cfg.sub || reason) && <p className="text-sm font-medium">{reason ?? cfg.sub}</p>}
        </div>
      </div>
      {person && (
        <div className="mx-5 mt-4 flex items-center gap-4 rounded-2xl bg-white/80 p-4">
          <Avatar name={person.fullName} size={64} />
          <div className="min-w-0">
            <p className="font-display truncate text-xl font-bold">{person.fullName}</p>
            <p className="text-sm text-ink/70">{person.category} · {person.department}</p>
            {"ticket" in result && <p className="font-mono text-xs text-ink/60">{result.ticket.passNo} · <StatusPill status={result.ticket.status} className="ml-1" /></p>}
            <div className="mt-1.5 flex flex-wrap gap-1">{segs.data?.map((s) => <Chip key={s.slug}>{s.short}</Chip>)}</div>
          </div>
        </div>
      )}
      {result.kind === "already" && <p className="mx-5 mt-3 text-sm">Previously: {fmtDateTime(result.previous.at)} by {result.previous.by} at {result.previous.location}</p>}
      {result.kind === "admitted" && <p className="mx-5 mt-3 text-sm">Recorded at {fmtTimeOnly(result.at)} for {checkpoint}.</p>}
      <div className="flex flex-wrap gap-2 p-5">
        {result.kind === "valid" && <Button size="lg" className="flex-1" onClick={() => onAdmit(result.ticket.id, result.participant.fullName, result.input)}>Admit &amp; check in</Button>}
        {(result.kind === "network" || result.kind === "error") && <Button size="lg" variant="secondary" icon={<RotateCcw className="size-4" />} onClick={onRetry}>Retry</Button>}
        <Button size="lg" variant={result.kind === "valid" ? "secondary" : "primary"} className={result.kind === "valid" ? "" : "flex-1"} onClick={onReset}>{result.kind === "valid" ? "Cancel" : "Scan next"}</Button>
      </div>
    </div>
  );
}

function CameraScanner({ paused, onCode }: { paused: boolean; onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"idle" | "starting" | "live" | "denied" | "unsupported" | "error">("idle");
  const stream = useRef<MediaStream | null>(null);
  const pausedRef = useRef(paused);
  const onCodeRef = useRef(onCode);
  useEffect(() => { pausedRef.current = paused; onCodeRef.current = onCode; });

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => stop, []);

  const start = async () => {
    if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) return setState("unsupported");
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      const v = video.current!;
      v.srcObject = stream.current;
      await v.play();
      setState("live");
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      let last = "";
      const tick = async () => {
        if (!stream.current) return;
        if (!pausedRef.current && v.readyState >= 2) {
          try {
            const codes = await detector.detect(v);
            const c = codes[0]?.rawValue;
            if (c && c !== last) {
              last = c;
              onCodeRef.current(c);
              setTimeout(() => (last = ""), 3000);
            }
          } catch { /* frame not ready */ }
        }
        setTimeout(tick, 250);
      };
      void tick();
    } catch (e) {
      stop();
      setState((e as DOMException).name === "NotAllowedError" ? "denied" : "error");
    }
  };

  return (
    <div>
      <div className="relative aspect-square max-h-[60svh] w-full overflow-hidden rounded-2xl bg-ink sm:aspect-video">
        <video ref={video} playsInline muted className={cn("size-full object-cover", state !== "live" && "hidden")} aria-label="Camera preview" />
        {state === "live" && <div aria-hidden className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-yellow shadow-[0_0_0_999px_rgba(0,0,0,.35)]" />}
        {state !== "live" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-paper">
            {state === "idle" && <Button variant="accent" size="lg" icon={<Camera className="size-5" />} onClick={start}>Start camera</Button>}
            {state === "starting" && <Loader2 className="size-8 animate-spin" aria-label="Starting camera" />}
            {state === "denied" && <p><CameraOff className="mx-auto mb-2 size-8" />Camera permission denied. Allow camera access in your browser settings, or use manual entry.</p>}
            {state === "unsupported" && <p><CameraOff className="mx-auto mb-2 size-8" />This browser can&apos;t scan QR codes natively (try Chrome on Android). Use manual entry instead.</p>}
            {state === "error" && <p><CameraOff className="mx-auto mb-2 size-8" />Couldn&apos;t start the camera. <button className="underline" onClick={start}>Try again</button></p>}
          </div>
        )}
      </div>
      {state === "live" && <div className="mt-2 flex justify-between text-xs text-ink/55"><span>{paused ? "Paused. Clear the result to scan the next ticket." : "Point the camera at a ticket QR code."}</span><button className="font-semibold underline" onClick={() => { stop(); setState("idle"); }}>Stop camera</button></div>}
    </div>
  );
}

function PersonSearch({ query, setQuery, onPick }: { query: string; setQuery: (q: string) => void; onPick: (passNo: string) => void }) {
  const res = useServiceQuery(() => api.searchParticipants(query), [query]);
  return (
    <div>
      <label htmlFor="person-q" className="sr-only">Search by name, registration ref, student ID or email</label>
      <input id="person-q" type="search" className={cn(inputCls, "h-12 text-base")} placeholder="Name, ref, student ID…" value={query} onChange={(e) => setQuery(e.target.value)} />
      {query.trim().length >= 2 && (
        <ul className="mt-2 divide-y divide-ink/5 rounded-2xl border border-ink/10">
          {res.loading && !res.data && <li className="px-4 py-3 text-sm text-ink/55">Searching…</li>}
          {res.error && <li className="px-4 py-3 text-sm text-[#b3261e]">{res.error.message}</li>}
          {res.data?.length === 0 && <li className="px-4 py-3 text-sm text-ink/55">No matches.</li>}
          {res.data?.map((p) => (
            <li key={p.id}>
              <button onClick={() => onPick(p.passNo)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper">
                <Avatar name={p.fullName} size={36} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.fullName}</span><span className="font-mono text-xs text-ink/55">{p.passNo} · {p.studentId}</span></span>
                <StatusPill status={p.ticketStatus} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DemoHints({ onUse }: { onUse: (c: string) => void }) {
  const q = useServiceQuery(() => api.listTickets(), []);
  if (!q.data) return null;
  const pick = (f: (t: Awaited<ReturnType<typeof api.listTickets>>[number]) => boolean) => q.data!.find(f);
  const samples = [
    ["Valid", pick((t) => t.status === "valid" && !t.checkIns.length)],
    ["Already checked in", pick((t) => t.status === "checked_in")],
    ["Payment pending", pick((t) => t.status === "payment_pending")],
    ["Registration pending", pick((t) => t.status === "registration_pending")],
    ["Suspended", pick((t) => t.status === "suspended")],
    ["Revoked (reissued)", pick((t) => t.revokedCredentials.length > 0)],
  ] as const;
  return (
    <details className="mt-4 rounded-2xl border border-dashed border-ink/25 bg-yellow/20 p-4 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold"><Lightbulb className="size-4" /> Demo credentials to try</summary>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {samples.map(([label, t]) =>
          t ? (
            <li key={label}>
              <button onClick={() => onUse(label.startsWith("Revoked") ? t.revokedCredentials[0] : t.credential)} className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-left hover:border-ink/40">
                <span className="block text-xs font-bold">{label}</span>
                <span className="font-mono text-xs text-ink/65">{label.startsWith("Revoked") ? t.revokedCredentials[0] : t.credential}</span>
              </button>
            </li>
          ) : null,
        )}
        <li><button onClick={() => onUse("DEMO-NOTATICKET")} className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-left hover:border-ink/40"><span className="block text-xs font-bold">Invalid</span><span className="font-mono text-xs text-ink/65">DEMO-NOTATICKET</span></button></li>
      </ul>
      <p className="mt-2 text-xs text-ink/60">Turn on “Network unavailable” in the demo controls to see the offline state. Reissue a ticket in Admin › Tickets to get a revoked credential.</p>
    </details>
  );
}
