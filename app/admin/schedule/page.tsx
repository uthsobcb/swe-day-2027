"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, LayoutList, Pencil, Plus, Rows3, Send, Trash2 } from "lucide-react";
import type { ScheduleActivity } from "@/types/platform";
import type { ScheduleCategory, VenueId } from "@/types";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, ConfirmButton, EmptyState, Field, Modal, Notice, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { Gate } from "@/features/admin-competition/shared";
import { scheduleCategories, venues } from "@/config/schedule";
import { toMinutes, venueConflicts } from "@/lib/platform-utils";
import { accentFg, accentHex, cn } from "@/lib/accent";
import { DEMO_MODE } from "@/lib/demo-mode";

export default function SchedulePage() {
  return <Gate perm="segments.manage"><ScheduleAdmin /></Gate>;
}

const catOf = (c: ScheduleCategory) => scheduleCategories.find((x) => x.id === c)!;

function ScheduleAdmin() {
  const q = useServiceQuery(() => Promise.all([api.getSchedule({ includeUnpublished: true }), api.getSegments({ includeUnpublished: true })]), []);
  const status = useServiceQuery(() => api.getSchedule({ includeUnpublished: true }).then((all) => (all.some((a) => !a.published) ? "draft" : "published")), []);
  const [view, setView] = useState<"timeline" | "list">("timeline");
  const [editing, setEditing] = useState<ScheduleActivity | null>(null);
  const { run } = useAction();

  return (
    <>
      <PageHeader
        eyebrow="Event"
        title="Schedule"
        description="The tentative SWE-DAY rundown. Overlaps between parallel activities are expected; same-venue conflicts are flagged for review, never auto-resolved."
        actions={<>
          <div role="group" aria-label="View" className="flex rounded-full border border-ink/20 bg-white p-0.5">
            {([["timeline", Rows3], ["list", LayoutList]] as const).map(([v, I]) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold capitalize", view === v ? "bg-ink text-paper" : "text-ink/60")}><I className="size-4" />{v}</button>
            ))}
          </div>
          <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setEditing({ id: `act-${Math.random().toString(36).slice(2, 7)}`, title: "", start: "10:00", end: "11:00", venues: [], category: "competition", published: false })}>Add activity</Button>
          <ConfirmButton icon={<Send className="size-4" />} disabled={status.data === "published"}
            confirm={{ title: "Publish schedule changes?", description: "All participants get an in-app notification that the schedule changed. The schedule stays labelled as tentative.", confirmLabel: "Publish schedule" }}
            onConfirm={() => run("pub", () => api.setScheduleStatus("published"), "Schedule published")}>
            Publish
          </ConfirmButton>
        </>}
      >
        <div className="mt-3"><StatusPill status={status.data ?? "draft"} label={status.data === "published" ? "Published" : "Unpublished changes"} /></div>
      </PageHeader>
      <Async q={q} empty={([a]) => !a.length && <EmptyState title="No activities" action={<Button size="sm" onClick={() => setEditing({ id: `act-${Date.now()}`, title: "", start: "10:00", end: "11:00", venues: [], category: "competition", published: false })}>Add activity</Button>} />}>
        {([acts, segs]) => {
          const conflicts = venueConflicts(acts);
          const conflicted = new Set(conflicts.flat().map((a) => a.id));
          return (
            <>
              {conflicts.length > 0 && (
                <Notice tone="warning" className="mb-5" title={`${conflicts.length} same-venue overlap${conflicts.length > 1 ? "s" : ""} to review`}>
                  <ul className="mt-1 list-disc pl-5">
                    {conflicts.map(([a, b]) => <li key={a.id + b.id}><strong>{a.title}</strong> ({a.start}–{a.end}) and <strong>{b.title}</strong> ({b.start}–{b.end}) share {a.venues.filter((v) => b.venues.includes(v)).map((v) => venues.find((x) => x.id === v)?.short).join(", ")}</li>)}
                  </ul>
                  <p className="mt-1 text-xs">Some overlaps are intentional in the preliminary plan (e.g. setup during registration). Confirm with organizers.</p>
                </Notice>
              )}
              {view === "timeline" ? <Timeline acts={acts} conflicted={conflicted} onEdit={setEditing} /> : (
                <Card className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <caption className="sr-only">Schedule activities</caption>
                    <thead className="bg-paper text-left text-xs font-bold tracking-wide text-ink/55 uppercase"><tr><th className="px-4 py-2">Time</th><th className="px-4 py-2">Activity</th><th className="px-4 py-2">Venue</th><th className="px-4 py-2">Category</th><th className="px-4 py-2">Status</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {[...acts].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)).map((a) => (
                        <tr key={a.id} className={cn("border-t border-ink/5", conflicted.has(a.id) && "bg-coral/10")}>
                          <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{a.start}–{a.end}</td>
                          <td className="px-4 py-2.5"><span className="font-semibold">{a.title}</span>{conflicted.has(a.id) && <AlertTriangle className="ml-1.5 inline size-3.5 text-[#b3261e]" aria-label="Venue conflict" />}{a.segments?.length ? <span className="block text-xs text-ink/55">{a.segments.map((s) => segs.find((x) => x.slug === s)?.short ?? s).join(", ")}</span> : null}</td>
                          <td className="px-4 py-2.5">{a.venues.map((v) => venues.find((x) => x.id === v)?.short).join(", ") || "TBA"}</td>
                          <td className="px-4 py-2.5"><span className="rounded px-2 py-0.5 text-xs font-semibold" style={{ background: accentHex[catOf(a.category).accent], color: accentFg[catOf(a.category).accent] }}>{catOf(a.category).label}</span></td>
                          <td className="px-4 py-2.5"><StatusPill status={a.published ? "published" : "draft"} /></td>
                          <td className="px-4 py-2.5"><ActivityActions a={a} onEdit={() => setEditing(a)} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              )}
              {editing && <ActivityModal a={editing} segs={segs.map((s) => ({ slug: s.slug, name: s.short }))} all={acts} onClose={() => setEditing(null)} />}
            </>
          );
        }}
      </Async>
    </>
  );
}

function ActivityActions({ a, onEdit }: { a: ScheduleActivity; onEdit: () => void }) {
  const { run } = useAction();
  return (
    <div className="flex gap-1">
      <Button size="xs" variant="ghost" aria-label={`Edit ${a.title}`} onClick={onEdit}><Pencil className="size-3.5" /></Button>
      <ConfirmButton size="xs" variant="ghost" aria-label={`Delete ${a.title}`} confirm={{ title: `Delete “${a.title}”?`, description: "Removed from the schedule draft. Publish to notify participants.", tone: "danger", confirmLabel: "Delete" }} onConfirm={() => run("del", () => api.deleteActivity(a.id), "Activity deleted")}><Trash2 className="size-3.5" /></ConfirmButton>
    </div>
  );
}

function Timeline({ acts, conflicted, onEdit }: { acts: ScheduleActivity[]; conflicted: Set<string>; onEdit: (a: ScheduleActivity) => void }) {
  const start = Math.floor(Math.min(...acts.map((a) => toMinutes(a.start))) / 60) * 60;
  const end = Math.ceil(Math.max(...acts.map((a) => toMinutes(a.end))) / 60) * 60;
  const span = end - start || 60;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => start / 60 + i);
  const pct = (t: string) => ((toMinutes(t) - start) / span) * 100;
  const lanes = useMemo(() => venues.map((v) => {
    const items = acts.filter((a) => a.venues.includes(v.id)).sort((a, b) => a.start.localeCompare(b.start));
    const rows: ScheduleActivity[][] = [];
    for (const it of items) {
      const row = rows.find((r) => toMinutes(r[r.length - 1].end) <= toMinutes(it.start));
      if (row) row.push(it); else rows.push([it]);
    }
    return { v, rows };
  }), [acts]);
  return (
    <Card className="overflow-x-auto p-4">
      <div className="min-w-[960px]">
        <div className="relative ml-36 h-6 text-xs text-ink/50" aria-hidden>
          {hours.map((h) => <span key={h} className="absolute -translate-x-1/2" style={{ left: `${((h * 60 - start) / span) * 100}%` }}>{String(h).padStart(2, "0")}:00</span>)}
        </div>
        {lanes.map(({ v, rows }) => (
          <div key={v.id} className="flex border-t border-ink/10 py-2">
            <div className="w-36 shrink-0 pr-3 text-sm font-semibold">{v.short}</div>
            <div className="relative flex-1 space-y-1" style={{ minHeight: 40 }}>
              {hours.map((h) => <span key={h} aria-hidden className="absolute inset-y-0 w-px bg-ink/5" style={{ left: `${((h * 60 - start) / span) * 100}%` }} />)}
              {rows.length === 0 && <p className="py-2 text-xs text-ink/35">Nothing scheduled</p>}
              {rows.map((row, i) => (
                <div key={i} className="relative h-10">
                  {row.map((a) => {
                    const c = catOf(a.category);
                    return (
                      <button key={a.id} onClick={() => onEdit(a)} title={`${a.title} ${a.start}–${a.end}`}
                        className={cn("absolute inset-y-0 overflow-hidden rounded-lg border px-2 text-left text-xs leading-tight font-semibold hover:z-10 hover:shadow-md", conflicted.has(a.id) ? "border-[#b3261e] ring-2 ring-coral" : "border-ink/20", !a.published && "border-dashed")}
                        style={{ left: `${pct(a.start)}%`, width: `${pct(a.end) - pct(a.start)}%`, background: accentHex[c.accent], color: accentFg[c.accent] }}>
                        <span className="block truncate">{a.title}</span>
                        <span className="block truncate font-mono opacity-70">{a.start}–{a.end}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          {scheduleCategories.map((c) => <span key={c.id} className="flex items-center gap-1.5"><span className="size-3 rounded border border-ink/20" style={{ background: accentHex[c.accent] }} />{c.label}</span>)}
          <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-dashed border-ink/50" />Unpublished</span>
        </div>
      </div>
    </Card>
  );
}

function ActivityModal({ a: initial, segs, all, onClose }: { a: ScheduleActivity; segs: { slug: string; name: string }[]; all: ScheduleActivity[]; onClose: () => void }) {
  const [a, setA] = useState(initial);
  const [touched, setTouched] = useState(false);
  const { run, pending } = useAction();
  const exists = all.some((x) => x.id === a.id);
  const timeErr = a.start >= a.end ? "End must be after start." : null;
  const clashes = venueConflicts([...all.filter((x) => x.id !== a.id), a]).filter(([x, y]) => x.id === a.id || y.id === a.id).map(([x, y]) => (x.id === a.id ? y : x));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <Modal open onClose={onClose} size="lg" title={exists ? "Edit activity" : "New activity"}
      footer={<>
        {exists && <ConfirmButton variant="danger" icon={<Trash2 className="size-4" />} confirm={{ title: `Delete “${initial.title}”?`, description: "Removed from the schedule draft. Publish to notify participants.", tone: "danger", confirmLabel: "Delete" }} onConfirm={async () => { if (await run("del", async () => { await api.deleteActivity(initial.id); return true; }, "Activity deleted")) onClose(); }}>Delete</ConfirmButton>}
        <Button variant="secondary" onClick={onClose} className="ml-auto">Cancel</Button>
        <Button loading={pending === "save"} onClick={async () => {
          setTouched(true);
          if (!a.title.trim() || timeErr) return;
          if (await run("save", async () => { await api.saveActivity({ ...a, published: false }); return true; }, DEMO_MODE || !a.published ? "Saved to draft — publish to notify participants" : "Saved. This activity is already published, so the change is live.")) onClose();
        }}>Save</Button>
      </>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" htmlFor="ac-t" required error={touched && !a.title.trim() ? "Title is required." : null} className="sm:col-span-2"><input id="ac-t" className={inputCls} value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} /></Field>
        <Field label="Start" htmlFor="ac-s"><input id="ac-s" type="time" step={300} className={inputCls} value={a.start} onChange={(e) => setA({ ...a, start: e.target.value })} /></Field>
        <Field label="End" htmlFor="ac-e" error={timeErr}><input id="ac-e" type="time" step={300} className={inputCls} value={a.end} onChange={(e) => setA({ ...a, end: e.target.value })} aria-invalid={!!timeErr || undefined} /></Field>
        <Field label="Category" htmlFor="ac-c">
          <select id="ac-c" className={inputCls} value={a.category} onChange={(e) => setA({ ...a, category: e.target.value as ScheduleCategory })}>{scheduleCategories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        </Field>
        <Field label="Coordinator" htmlFor="ac-co"><input id="ac-co" className={inputCls} value={a.coordinator ?? ""} onChange={(e) => setA({ ...a, coordinator: e.target.value || undefined })} /></Field>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-semibold">Venues</legend>
          <div className="mt-2 flex flex-wrap gap-2">{venues.map((v) => (
            <label key={v.id} className="flex cursor-pointer items-center rounded-full border border-ink/20 bg-white px-3 py-1.5 text-sm has-[:checked]:border-ink has-[:checked]:bg-yellow"><input type="checkbox" className="sr-only" checked={a.venues.includes(v.id)} onChange={() => setA({ ...a, venues: toggle<VenueId>(a.venues, v.id) })} />{v.short}</label>
          ))}</div>
        </fieldset>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-semibold">Linked segments</legend>
          <div className="mt-2 flex flex-wrap gap-2">{segs.map((s) => (
            <label key={s.slug} className="flex cursor-pointer items-center rounded-full border border-ink/20 bg-white px-3 py-1 text-xs has-[:checked]:border-ink has-[:checked]:bg-lime"><input type="checkbox" className="sr-only" checked={!!a.segments?.includes(s.slug)} onChange={() => setA({ ...a, segments: toggle(a.segments ?? [], s.slug) })} />{s.name}</label>
          ))}</div>
        </fieldset>
        <Field label="Description" htmlFor="ac-d" className="sm:col-span-2"><textarea id="ac-d" className={inputCls + " min-h-20"} value={a.description ?? ""} onChange={(e) => setA({ ...a, description: e.target.value || undefined })} /></Field>
      </div>
      {clashes.length > 0 && <Notice tone="warning" className="mt-4" title="Venue overlap">Overlaps with {clashes.map((c) => `${c.title} (${c.start}–${c.end})`).join(", ")}. You can still save; organizers decide.</Notice>}
    </Modal>
  );
}
