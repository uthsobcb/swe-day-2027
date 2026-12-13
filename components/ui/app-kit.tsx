"use client";

/**
 * Shared application UI for portal / admin / judge. Calmer than the public site, same brand:
 * paper background, ink borders, Space Grotesk headings, hard-shadow accents for emphasis.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AlertTriangle, Inbox, Loader2, Lock, RotateCcw, X, FlaskConical } from "lucide-react";
import { cn } from "@/lib/accent";
import { initials, titleCase } from "@/lib/platform-utils";
import { useDemoStore } from "@/stores/demo-store";
import { useSessionStore } from "@/stores/session-store";
import { refreshSession } from "@/services/http";
import { DEMO_MODE } from "@/lib/demo-mode";

/* ───────── Button ───────── */
const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[background,color,box-shadow,translate] duration-150 disabled:cursor-not-allowed disabled:opacity-50 active:translate-y-px";
const btnVariants = {
  primary: "bg-ink text-paper hover:bg-blue",
  accent: "bg-yellow text-ink border-2 border-ink shadow-[var(--shadow-hard-sm)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]",
  secondary: "bg-white text-ink border border-ink/20 hover:border-ink hover:bg-paper",
  ghost: "text-ink hover:bg-ink/5",
  danger: "bg-coral text-ink border border-ink/30 hover:bg-[#ff6b62]",
  success: "bg-lime text-ink border border-ink/30 hover:bg-[#a5ea4c]",
};
const btnSizes = { xs: "h-7 px-2.5 text-xs", sm: "h-9 px-3.5 text-sm", md: "h-11 px-5 text-sm", lg: "h-13 px-7 text-base" };
export type ButtonProps = {
  variant?: keyof typeof btnVariants;
  size?: keyof typeof btnSizes;
  loading?: boolean;
  icon?: ReactNode;
  href?: string;
} & ComponentProps<"button">;

export function Button({ variant = "primary", size = "md", loading, icon, href, className, children, disabled, ...rest }: ButtonProps) {
  const cls = cn(btnBase, btnVariants[variant], btnSizes[size], className);
  const inner = (
    <>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </>
  );
  if (href && !disabled) return <Link href={href} className={cls}>{inner}</Link>;
  return (
    <button type="button" className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {inner}
    </button>
  );
}

/* ───────── Status pills ───────── */
type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "violet" | "dark";
const toneCls: Record<Tone, string> = {
  neutral: "bg-ink/5 text-ink/70 border-ink/10",
  info: "bg-ice text-blue-deep border-blue/25",
  success: "bg-lime/60 text-ink border-ink/15",
  warning: "bg-yellow/70 text-ink border-ink/15",
  danger: "bg-coral/40 text-[#8a1c14] border-coral",
  violet: "bg-violet/40 text-ink border-violet",
  dark: "bg-ink text-paper border-ink",
};
const statusTone: Record<string, Tone> = {
  approved: "success", verified: "success", valid: "success", active: "success", registered: "success", published: "success", accepted: "success", evaluated: "success",
  complete: "success", completed: "success", issued: "success", submitted: "info", resubmitted: "info", checked_in: "dark", waived: "violet", eligible: "info",
  pending: "warning", registration_pending: "warning", payment_pending: "warning", verification_pending: "warning", pending_approval: "warning", pending_verification: "warning",
  draft: "neutral", not_started: "neutral", forming: "info", interested: "neutral", under_review: "violet", scheduled: "info", not_open: "neutral", open: "success", closed: "neutral",
  correction_requested: "warning", changes_requested: "warning", rejected: "danger", cancelled: "danger", suspended: "danger", revoked: "danger", failed: "danger", refunded: "neutral",
  disqualified: "danger", withdrawn: "neutral", disbanded: "neutral", locked: "dark", archived: "neutral", declined: "neutral",
  normal: "neutral", important: "warning", urgent: "danger",
};
const statusLabel: Record<string, string> = {
  checked_in: "Checked in", registration_pending: "Registration pending", payment_pending: "Payment pending", verification_pending: "Verification pending",
  pending_approval: "Pending approval", not_started: "Not started", under_review: "Under review", changes_requested: "Changes requested",
  correction_requested: "Correction requested", pending_verification: "Email unverified", not_open: "Not open", not_required: "No payment needed",
};
export const labelFor = (s: string) => statusLabel[s] ?? titleCase(s);

export function StatusPill({ status, label, tone, className }: { status?: string; label?: string; tone?: Tone; className?: string }) {
  const t = tone ?? statusTone[status ?? ""] ?? "neutral";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", toneCls[t], className)}>
      <span className={cn("size-1.5 rounded-full", t === "dark" ? "bg-lime" : "bg-current opacity-70")} aria-hidden />
      {label ?? labelFor(status ?? "")}
    </span>
  );
}

export function Chip({ children, className, ...rest }: ComponentProps<"span">) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md bg-ink/5 px-2 py-0.5 text-xs font-medium text-ink/70", className)} {...rest}>{children}</span>;
}

/* ───────── Layout primitives ───────── */
export function Card({ className, children, ...rest }: ComponentProps<"div">) {
  return <div className={cn("rounded-2xl border border-ink/10 bg-white", className)} {...rest}>{children}</div>;
}
export function CardHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-ink/10 px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-lg leading-tight font-bold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink/60">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions, children }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="mono-label text-blue">{eyebrow}</p>}
        <h1 className="font-display mt-1 text-3xl leading-[1.05] font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-ink/65">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Stat({ label, value, hint, icon, accent = "bg-white", className }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; accent?: string; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-ink/10 p-4", accent, className)}>
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-ink/65">
        <span>{label}</span>
        {icon && <span className="text-ink/45" aria-hidden>{icon}</span>}
      </div>
      <div className="font-display mt-2 text-3xl font-bold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink/55">{hint}</div>}
    </div>
  );
}

export function Progress({ value, max = 100, className, label }: { value: number; max?: number; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-ink/10", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full bg-blue transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Avatar({ name, src, size = 40, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 4;
  const bg = ["bg-yellow", "bg-lime", "bg-violet", "bg-ice"][hue];
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- local previews and Google avatars (no-referrer, or Google may refuse them)
    <img src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" className={cn("shrink-0 rounded-full border border-ink/15 object-cover", className)} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className={cn("font-display grid shrink-0 place-items-center rounded-full border border-ink/15 font-bold", bg, className)} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
}

/* ───────── States ───────── */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-ink/[0.07]", className)} aria-hidden />;
}
export function LoadingBlock({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={cn("h-14", i === 0 && "h-24")} />)}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

function StateBox({ icon, title, children, action, tone = "bg-white" }: { icon: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; tone?: string }) {
  return (
    <div className={cn("flex flex-col items-center rounded-2xl border border-dashed border-ink/20 px-6 py-12 text-center", tone)}>
      <div className="grid size-12 place-items-center rounded-2xl border-2 border-ink bg-paper shadow-[var(--shadow-hard-sm)]" aria-hidden>{icon}</div>
      <h3 className="font-display mt-4 text-lg font-bold">{title}</h3>
      {children && <div className="mt-1 max-w-md text-sm text-ink/60">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
export function EmptyState({ title, children, action, icon = <Inbox className="size-5" /> }: { title: ReactNode; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return <StateBox icon={icon} title={title} action={action}>{children}</StateBox>;
}
export function ErrorState({ error, onRetry, title = "Couldn't load this" }: { error?: Error | null; onRetry?: () => void; title?: string }) {
  return (
    <StateBox icon={<AlertTriangle className="size-5" />} title={title} tone="bg-coral/10" action={onRetry && <Button variant="secondary" size="sm" icon={<RotateCcw className="size-4" />} onClick={onRetry}>Try again</Button>}>
      <span role="alert">{error?.message ?? "Something went wrong."}</span>
    </StateBox>
  );
}
export function PermissionDenied({ children, action }: { children?: ReactNode; action?: ReactNode }) {
  return (
    <StateBox icon={<Lock className="size-5" />} title="You don't have access to this" action={action}>
      {children ?? "Your current role can't open this area. Switch role in the demo bar or ask an administrator."}
      <span className="mt-2 block text-xs text-ink/45">Hidden buttons are not a security boundary. The backend will enforce permissions.</span>
    </StateBox>
  );
}

/** Render a useServiceQuery result with loading/error handling. */
export function Async<T>({ q, children, skeleton, empty }: { q: { data?: T; error?: Error; loading: boolean; reload: () => void }; children: (d: T) => ReactNode; skeleton?: ReactNode; empty?: (d: T) => ReactNode | false }) {
  if (q.error && q.data === undefined) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (q.data === undefined) return <>{skeleton ?? <LoadingBlock />}</>;
  const e = empty?.(q.data);
  return <>{e || children(q.data)}</>;
}

/* ───────── Dialogs ───────── */
export function Modal({ open, onClose, title, description, children, footer, size = "md", tone }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl"; tone?: "danger" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-t`}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        "m-auto w-[calc(100%-1.5rem)] rounded-3xl border-2 border-ink bg-paper p-0 text-ink shadow-[var(--shadow-hard)] backdrop:bg-ink/50 backdrop:backdrop-blur-sm",
        { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" }[size],
      )}
    >
      {open && (
        <div className="flex max-h-[85svh] flex-col">
          <div className={cn("flex items-start justify-between gap-4 border-b border-ink/10 px-6 py-5", tone === "danger" && "bg-coral/25")}>
            <div>
              <h2 id={`${id}-t`} className="font-display text-xl font-bold">{title}</h2>
              {description && <div className="mt-1 text-sm text-ink/65">{description}</div>}
            </div>
            <button onClick={onClose} className="-m-1 rounded-full p-2 hover:bg-ink/10" aria-label="Close dialog"><X className="size-5" /></button>
          </div>
          {children && <div className="overflow-y-auto px-6 py-5">{children}</div>}
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-ink/10 px-6 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export type ConfirmOptions = {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "default";
  /** Require a written reason (audit trail). */
  requireReason?: boolean;
  reasonLabel?: string;
  /** Type-to-confirm for highly destructive actions. */
  typeToConfirm?: string;
  details?: ReactNode;
};

/** Button that opens a confirmation dialog. onConfirm may be async; dialog stays open on failure. */
export function ConfirmButton({ confirm, onConfirm, children, ...btn }: { confirm: ConfirmOptions; onConfirm: (reason: string) => Promise<unknown> | unknown } & Omit<ButtonProps, "onClick">) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...btn} onClick={() => setOpen(true)}>{children}</Button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} {...confirm} onConfirm={onConfirm} />
    </>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = "Confirm", tone = "default", requireReason, reasonLabel = "Reason (saved to the audit log)", typeToConfirm, details }: ConfirmOptions & { open: boolean; onClose: () => void; onConfirm: (reason: string) => Promise<unknown> | unknown }) {
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const blocked = (requireReason && reason.trim().length < 3) || (typeToConfirm && typed !== typeToConfirm);
  const close = () => {
    setReason("");
    setTyped("");
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      tone={tone === "danger" ? "danger" : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            loading={busy}
            disabled={!!blocked}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await onConfirm(reason.trim());
                if (r !== false) close();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {(details || requireReason || typeToConfirm) && (
        <div className="space-y-4">
          {details}
          {requireReason && (
            <Field label={reasonLabel} htmlFor={`${id}-r`} required>
              <textarea id={`${id}-r`} className={inputCls + " min-h-20"} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why. Visible to other staff." />
            </Field>
          )}
          {typeToConfirm && (
            <Field label={<>Type <code className="rounded bg-ink/10 px-1 font-mono">{typeToConfirm}</code> to confirm</>} htmlFor={`${id}-c`}>
              <input id={`${id}-c`} className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </Field>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ───────── Tabs ───────── */
export function Tabs<T extends string>({ tabs, value, onChange, className, label }: { tabs: { id: T; label: ReactNode; count?: number; disabled?: boolean }[]; value: T; onChange: (id: T) => void; className?: string; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number, dir: number) => {
    const n = tabs.length;
    for (let k = 1; k <= n; k++) {
      const j = (i + dir * k + n) % n;
      if (!tabs[j].disabled) {
        refs.current[j]?.focus();
        onChange(tabs[j].id);
        return;
      }
    }
  };
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-1 overflow-x-auto border-b border-ink/10 [scrollbar-width:none]", className)}>
      {tabs.map((t, i) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => void (refs.current[i] = el)}
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            disabled={t.disabled}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") move(i, 1);
              if (e.key === "ArrowLeft") move(i, -1);
            }}
            className={cn(
              "relative -mb-px flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40",
              on ? "border-ink text-ink" : "border-transparent text-ink/55 hover:text-ink",
            )}
          >
            {t.label}
            {t.count != null && <span className={cn("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-yellow" : "bg-ink/10")}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ───────── Forms ───────── */
export const inputCls =
  "w-full rounded-xl border border-ink/20 bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 transition-colors hover:border-ink/40 focus:border-blue focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-blue/25 disabled:cursor-not-allowed disabled:bg-ink/5 aria-[invalid=true]:border-coral aria-[invalid=true]:ring-coral/30";

export function Field({ label, htmlFor, hint, error, required, children, className }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: string | null; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-semibold">
        {label}
        {required && <span className="text-[#c0392b]" aria-hidden> *</span>}
      </label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="text-xs font-semibold text-[#b3261e]">{error}</p>
      ) : hint ? (
        <p id={htmlFor ? `${htmlFor}-hint` : undefined} className="text-xs text-ink/55">{hint}</p>
      ) : null}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search…", label = "Search", className }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink/40" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cn(inputCls, "pl-9")} />
    </div>
  );
}

/* ───────── Demo labelling ───────── */
export function DemoBanner({ children, className }: { children?: ReactNode; className?: string }) {
  if (!DEMO_MODE) return null;
  return (
    <div role="note" className={cn("flex items-start gap-2.5 rounded-xl border border-dashed border-ink/30 bg-yellow/30 px-3.5 py-2.5 text-xs text-ink/80", className)}>
      <FlaskConical className="mt-px size-4 shrink-0" aria-hidden />
      <span>{children ?? "Demo data. Fictional records, simulated workflow. Nothing here is a real operation."}</span>
    </div>
  );
}

export function Notice({ tone = "info", title, children, className, action }: { tone?: "info" | "warning" | "danger" | "success"; title?: ReactNode; children?: ReactNode; className?: string; action?: ReactNode }) {
  const t = { info: "bg-ice border-blue/30", warning: "bg-yellow/40 border-ink/20", danger: "bg-coral/25 border-coral", success: "bg-lime/40 border-ink/15" }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "note"} className={cn("flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm", t, className)}>
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className="text-ink/75">{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Mounts once per app shell: loads the live session, or rehydrates the persisted demo store. */
export function DemoStoreHydrator() {
  useEffect(() => {
    if (!DEMO_MODE) {
      if (!useSessionStore.getState().hydrated) void refreshSession().catch(() => useSessionStore.setState({ hydrated: true, session: null }));
      return;
    }
    const p = useDemoStore.persist;
    const done = () => useDemoStore.setState({ hydrated: true });
    if (p.hasHydrated()) done();
    else void Promise.resolve(p.rehydrate()).then(done);
  }, []);
  return null;
}
