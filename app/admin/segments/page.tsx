"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, Copy, Eye, EyeOff, FormInput, Plus, Scale, Settings2 } from "lucide-react";
import type { WorkflowKind } from "@/types/platform";
import type { SegmentCategory, Accent } from "@/types";
import { api, type SegmentView } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, ConfirmButton, EmptyState, Field, Modal, PageHeader, StatusPill, Tabs, inputCls, DemoBanner } from "@/components/ui/app-kit";
import { categories } from "@/config/segments";
import { workflows } from "@/config/workflows";
import { AccentDot, Gate, useSegmentScope } from "@/features/admin-competition/shared";
import { accentHex } from "@/lib/accent";

type View = "active" | "archived" | "all";

export default function SegmentsPage() {
  return (
    <Gate perm="segments.manage">
      <SegmentsAdmin />
    </Gate>
  );
}

function SegmentsAdmin() {
  const [view, setView] = useState<View>("active");
  const [creating, setCreating] = useState(false);
  const inScope = useSegmentScope();
  const q = useServiceQuery(() => Promise.all([api.getSegments({ includeUnpublished: true }), api.getAdminAnalytics()]), []);
  const { run, pending } = useAction();

  return (
    <>
      <PageHeader
        eyebrow="Competitions"
        title="Segments"
        description="Registration windows, submission windows and visibility for every SWE-DAY segment."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New segment</Button>}
      />
      <Async q={q}>
        {([segs, analytics]) => {
          const scoped = segs.filter((s) => inScope(s.slug));
          const shown = scoped.filter((s) => (view === "all" ? true : view === "archived" ? s.admin.archived : !s.admin.archived));
          const count = (slug: string) => analytics.bySegment.find((b) => b.slug === slug)?.count ?? 0;
          return (
            <>
              <Tabs
                label="Segment filter"
                value={view}
                onChange={setView}
                className="mb-5"
                tabs={[
                  { id: "active", label: "Active", count: scoped.filter((s) => !s.admin.archived).length },
                  { id: "archived", label: "Archived", count: scoped.filter((s) => s.admin.archived).length },
                  { id: "all", label: "All", count: scoped.length },
                ]}
              />
              {shown.length === 0 ? (
                <EmptyState title="No segments here">{view === "archived" ? "Archived segments appear here." : "Create a segment to get started."}</EmptyState>
              ) : (
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {shown.map((s) => (
                    <li key={s.slug}>
                      <SegmentCard s={s} registrants={count(s.slug)} busy={pending} run={run} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Async>
      <CreateSegment open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function SegmentCard({ s, registrants, busy, run }: { s: SegmentView; registrants: number; busy: string | null; run: ReturnType<typeof useAction>["run"] }) {
  const a = s.admin;
  const toggleWindow = (key: "registration" | "submissions") => {
    const next = a[key] === "open" ? "closed" : "open";
    return (
      <ConfirmButton
        size="xs"
        variant={a[key] === "open" ? "secondary" : "success"}
        disabled={a.archived}
        confirm={{
          title: `${next === "open" ? "Open" : "Close"} ${key} for ${s.name}?`,
          description: next === "closed" ? `Participants will no longer be able to ${key === "registration" ? "register" : "submit or edit submissions"}.` : `Participants will be able to ${key === "registration" ? "register" : "submit"} immediately.`,
          requireReason: true,
          confirmLabel: next === "open" ? "Open" : "Close",
          tone: next === "closed" ? "danger" : "default",
        }}
        onConfirm={(reason) => run(`${key}-${s.slug}`, () => api.updateSegmentAdmin(s.slug, { [key]: next }, reason), `${labelOf(key)} ${next}`)}
      >
        {a[key] === "open" ? "Close" : "Open"} {key === "registration" ? "registration" : "submissions"}
      </ConfirmButton>
    );
  };
  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <div className="h-1.5" style={{ background: accentHex[s.accent] }} aria-hidden />
      <div className="flex-1 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display flex items-center gap-2 text-lg leading-tight font-bold">
              <AccentDot accent={s.accent} />
              <Link href={`/admin/segments/${s.slug}`} className="truncate hover:underline">{s.name}</Link>
            </h2>
            <p className="mt-0.5 text-xs text-ink/55">{categories.find((c) => c.id === s.category)?.label} · {workflows[a.workflow].label}{a.teamBased ? " · Team" : ""}{s.custom ? " · Custom" : ""}</p>
          </div>
          {a.archived ? <StatusPill status="archived" /> : a.published ? <StatusPill status="published" /> : <StatusPill status="draft" label="Unpublished" />}
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-xs text-ink/50">Registrants</dt><dd className="font-display text-xl font-bold tabular-nums">{registrants}</dd></div>
          <div><dt className="text-xs text-ink/50">Registration</dt><dd><StatusPill status={a.registration} /></dd></div>
          <div><dt className="text-xs text-ink/50">Submissions</dt><dd><StatusPill status={a.submissions} /></dd></div>
        </dl>
        <p className="mt-3 text-xs text-ink/55">Capacity: {a.capacity ?? "not set"} · Team size: {a.teamBased ? a.teamMax ?? "not announced" : "individual"}</p>
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-ink/10 bg-paper/60 px-4 py-3">
        {toggleWindow("registration")}
        {toggleWindow("submissions")}
        <Button size="xs" variant="ghost" icon={a.published ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />} loading={busy === `pub-${s.slug}`} disabled={a.archived} onClick={() => run(`pub-${s.slug}`, () => api.updateSegmentAdmin(s.slug, { published: !a.published }), a.published ? "Segment unpublished" : "Segment published")}>
          {a.published ? "Unpublish" : "Publish"}
        </Button>
        <div className="ml-auto flex gap-1">
          <Button size="xs" variant="ghost" href={`/admin/segments/${s.slug}`} aria-label={`Settings for ${s.name}`}><Settings2 className="size-3.5" /></Button>
          <Button size="xs" variant="ghost" href={`/admin/segments/${s.slug}/form-builder`} aria-label={`Form builder for ${s.name}`}><FormInput className="size-3.5" /></Button>
          <Button size="xs" variant="ghost" href={`/admin/segments/${s.slug}/rubric`} aria-label={`Rubric for ${s.name}`}><Scale className="size-3.5" /></Button>
          <Button size="xs" variant="ghost" aria-label={`Duplicate ${s.name}`} loading={busy === `dup-${s.slug}`} onClick={() => run(`dup-${s.slug}`, () => api.duplicateSegment(s.slug), (r) => `Created ${r.name}`)}><Copy className="size-3.5" /></Button>
          <ConfirmButton
            size="xs"
            variant="ghost"
            aria-label={a.archived ? `Restore ${s.name}` : `Archive ${s.name}`}
            confirm={{ title: a.archived ? `Restore ${s.name}?` : `Archive ${s.name}?`, description: a.archived ? "The segment returns to the active list (still unpublished until you publish it)." : "Archived segments are hidden from participants. Records are kept.", requireReason: true, tone: a.archived ? "default" : "danger", confirmLabel: a.archived ? "Restore" : "Archive" }}
            onConfirm={(reason) => run(`arc-${s.slug}`, () => api.updateSegmentAdmin(s.slug, a.archived ? { archived: false } : { archived: true, published: false }, reason), a.archived ? "Segment restored" : "Segment archived")}
          >
            {a.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
          </ConfirmButton>
        </div>
      </div>
    </Card>
  );
}
const labelOf = (k: string) => (k === "registration" ? "Registration" : "Submissions");

const accents: Accent[] = ["blue", "navy", "yellow", "lime", "violet", "coral", "ice"];

function CreateSegment({ open, onClose }: { open: boolean; onClose: () => void }) {
  const blank = { name: "", slug: "", short: "", category: "tech" as SegmentCategory, accent: "blue" as Accent, description: "", workflow: "project" as WorkflowKind, teamBased: false };
  const [f, setF] = useState(blank);
  const [touched, setTouched] = useState(false);
  const { run, pending } = useAction();
  const slug = (f.slug || f.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const err = touched && !f.name.trim() ? "Name is required." : null;
  const close = () => { setF(blank); setTouched(false); onClose(); };
  return (
    <Modal
      open={open}
      onClose={close}
      title="New segment"
      description="Created unpublished, with registration and submissions closed. An empty submission form is added for you."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button
            loading={pending === "create"}
            onClick={async () => {
              setTouched(true);
              if (!f.name.trim()) return;
              const r = await run("create", () => api.createSegment({ ...f, slug, short: f.short || f.name }), (s) => `Created ${s.name}`);
              if (r) close();
            }}
          >
            Create segment
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="ns-name" required error={err}><input id="ns-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!err || undefined} /></Field>
        <Field label="Slug" htmlFor="ns-slug" hint={`URL: /segments/${slug || "…"}`}><input id="ns-slug" className={inputCls} value={f.slug} placeholder={slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /></Field>
        <Field label="Short name" htmlFor="ns-short"><input id="ns-short" className={inputCls} value={f.short} onChange={(e) => setF({ ...f, short: e.target.value })} /></Field>
        <Field label="Category" htmlFor="ns-cat">
          <select id="ns-cat" className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as SegmentCategory })}>
            {categories.filter((c) => c.id !== "all").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Workflow" htmlFor="ns-wf" hint="Decides the participant workspace tabs and journey.">
          <select id="ns-wf" className={inputCls} value={f.workflow} onChange={(e) => setF({ ...f, workflow: e.target.value as WorkflowKind })}>
            {Object.entries(workflows).map(([k, w]) => <option key={k} value={k}>{w.label}</option>)}
          </select>
        </Field>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold">Accent</legend>
          <div className="flex flex-wrap gap-2">
            {accents.map((a) => (
              <label key={a} className="cursor-pointer">
                <input type="radio" name="ns-accent" className="peer sr-only" checked={f.accent === a} onChange={() => setF({ ...f, accent: a })} />
                <span className="block size-8 rounded-full border-2 border-ink/20 peer-checked:border-ink peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-focus-visible:ring-2 peer-focus-visible:ring-blue" style={{ background: accentHex[a] }} title={a} />
                <span className="sr-only">{a}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" className="size-4 accent-blue" checked={f.teamBased} onChange={(e) => setF({ ...f, teamBased: e.target.checked })} /> Team-based segment</label>
        <Field label="Description" htmlFor="ns-desc" className="sm:col-span-2"><textarea id="ns-desc" className={inputCls + " min-h-20"} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
      <DemoBanner className="mt-4">Team size limits, capacity and deadlines stay unset until organizers confirm them.</DemoBanner>
    </Modal>
  );
}
