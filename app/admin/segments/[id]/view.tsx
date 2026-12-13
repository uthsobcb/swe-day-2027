"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, FormInput, Save, Scale } from "lucide-react";
import type { SegmentAdmin, WorkflowKind } from "@/types/platform";
import type { VenueId } from "@/types";
import { api, type SegmentView } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Notice, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { workflows } from "@/config/workflows";
import { venues } from "@/config/schedule";
import { AccentDot, Gate, fromLocalInput, toLocalInput, useSegmentScope } from "@/features/admin-competition/shared";
import type { User } from "@/types/platform";

export function View() {
  const { id } = useParams<{ id: string }>();
  const q = useServiceQuery(() => Promise.all([api.getSegment(id, { includeUnpublished: true }), api.listStaff()]), [id]);
  const inScope = useSegmentScope();
  return (
    <Gate perm="segments.manage">
      <Async q={q}>
        {([seg, staff]) =>
          !seg ? (
            <EmptyState title="Segment not found" action={<Button href="/admin/segments">Back to segments</Button>}>No segment uses “{id}”.</EmptyState>
          ) : !inScope(seg.slug) ? (
            <EmptyState title="Outside your scope" action={<Button href="/admin/segments">Back to segments</Button>}>You coordinate other segments.</EmptyState>
          ) : (
            <Settings key={seg.slug + JSON.stringify(seg.admin)} seg={seg} staff={staff.users} />
          )
        }
      </Async>
    </Gate>
  );
}

function Settings({ seg, staff }: { seg: SegmentView; staff: User[] }) {
  const [f, setF] = useState<SegmentAdmin>(seg.admin);
  const [confirm, setConfirm] = useState(false);
  const { run, pending } = useAction();
  const dirty = JSON.stringify(f) !== JSON.stringify(seg.admin);
  const set = <K extends keyof SegmentAdmin>(k: K, v: SegmentAdmin[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const coordinators = staff.filter((u) => u.role === "coordinator");
  const judges = staff.filter((u) => u.role === "judge");
  const deadlineBad = f.registrationDeadline && f.submissionDeadline && f.submissionDeadline < f.registrationDeadline;

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/admin/segments" className="inline-flex items-center gap-1 hover:underline"><ArrowLeft className="size-3" /> Segments</Link>}
        title={<span className="flex items-center gap-3"><AccentDot accent={seg.accent} className="size-4" />{seg.name}</span>}
        description={seg.description}
        actions={
          <>
            <Button variant="secondary" href={`/admin/segments/${seg.slug}/form-builder`} icon={<FormInput className="size-4" />}>Submission form</Button>
            <Button variant="secondary" href={`/admin/segments/${seg.slug}/rubric`} icon={<Scale className="size-4" />}>Rubric</Button>
          </>
        }
      >
        <div className="mt-3 flex flex-wrap gap-2">
          {f.archived ? <StatusPill status="archived" /> : <StatusPill status={f.published ? "published" : "draft"} label={f.published ? "Published" : "Unpublished"} />}
          <StatusPill status={f.registration} label={`Registration: ${f.registration.replace("_", " ")}`} />
          <StatusPill status={f.submissions} label={`Submissions: ${f.submissions.replace("_", " ")}`} />
        </div>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Windows & capacity" description="Leave blank when organizers haven't confirmed a value." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Registration" htmlFor="s-reg">
              <select id="s-reg" className={inputCls} value={f.registration} onChange={(e) => set("registration", e.target.value as SegmentAdmin["registration"])}>
                <option value="not_open">Not open</option><option value="open">Open</option><option value="closed">Closed</option>
              </select>
            </Field>
            <Field label="Submissions" htmlFor="s-sub">
              <select id="s-sub" className={inputCls} value={f.submissions} onChange={(e) => set("submissions", e.target.value as SegmentAdmin["submissions"])}>
                <option value="not_open">Not open</option><option value="open">Open</option><option value="closed">Closed</option>
              </select>
            </Field>
            <Field label="Registration deadline" htmlFor="s-rd" hint={f.registrationDeadline ? "Asia/Dhaka time" : "TBA"}>
              <input id="s-rd" type="datetime-local" className={inputCls} value={toLocalInput(f.registrationDeadline)} onChange={(e) => set("registrationDeadline", fromLocalInput(e.target.value))} />
            </Field>
            <Field label="Submission deadline" htmlFor="s-sd" hint={f.submissionDeadline ? "Asia/Dhaka time" : "TBA"} error={deadlineBad ? "Submission deadline is before the registration deadline." : null}>
              <input id="s-sd" type="datetime-local" className={inputCls} value={toLocalInput(f.submissionDeadline)} onChange={(e) => set("submissionDeadline", fromLocalInput(e.target.value))} aria-invalid={deadlineBad || undefined} />
            </Field>
            <Field label="Capacity" htmlFor="s-cap" hint={f.capacity == null ? "Not set — no limit enforced" : "Registrations stop when full"}>
              <input id="s-cap" type="number" min={1} className={inputCls} value={f.capacity ?? ""} placeholder="Not set" onChange={(e) => set("capacity", e.target.value ? Math.max(1, Number(e.target.value)) : null)} />
            </Field>
            <Field label="External platform URL" htmlFor="s-url" hint="e.g. a CTF platform. Optional.">
              <input id="s-url" type="url" className={inputCls} value={f.externalUrl ?? ""} placeholder="https://" onChange={(e) => set("externalUrl", e.target.value || null)} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Format" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Workflow" htmlFor="s-wf" hint={workflows[f.workflow].steps.join(" → ")} className="sm:col-span-2">
              <select id="s-wf" className={inputCls} value={f.workflow} onChange={(e) => set("workflow", e.target.value as WorkflowKind)}>
                {Object.entries(workflows).map(([k, w]) => <option key={k} value={k}>{w.label}</option>)}
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-4 accent-blue" checked={f.teamBased} onChange={(e) => set("teamBased", e.target.checked)} /> Team-based</label>
            <Field label="Max team size" htmlFor="s-tm" hint={f.teamMax == null ? "Not announced — no limit enforced" : undefined}>
              <input id="s-tm" type="number" min={1} max={20} disabled={!f.teamBased} className={inputCls} value={f.teamMax ?? ""} placeholder="Not announced" onChange={(e) => set("teamMax", e.target.value ? Math.max(1, Number(e.target.value)) : null)} />
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-semibold">Venues</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {venues.map((v) => (
                  <label key={v.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-ink/20 bg-white px-3 py-1.5 text-sm has-[:checked]:border-ink has-[:checked]:bg-yellow">
                    <input type="checkbox" className="sr-only" checked={f.venueIds.includes(v.id)} onChange={() => set("venueIds", toggle<VenueId>(f.venueIds, v.id))} />
                    {v.short}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </Card>

        <Card>
          <CardHeader title="Coordinators" description="Coordinators manage this segment's teams, submissions and announcements." />
          <PeoplePicker people={coordinators} value={f.coordinatorIds} onToggle={(id) => set("coordinatorIds", toggle(f.coordinatorIds, id))} empty="No coordinators on staff yet." />
        </Card>
        <Card>
          <CardHeader title="Judges" description="Judges eligible for assignment in this segment." />
          <PeoplePicker people={judges} value={f.judgeIds} onToggle={(id) => set("judgeIds", toggle(f.judgeIds, id))} empty="No judges on staff yet." />
        </Card>
      </div>

      <div className="sticky bottom-4 z-10 mt-6 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-ink/15 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        {dirty ? <span className="mr-auto text-sm font-semibold">Unsaved changes</span> : <span className="mr-auto text-sm text-ink/55">All changes saved</span>}
        <Button variant="secondary" disabled={!dirty} onClick={() => setF(seg.admin)}>Discard</Button>
        <Button icon={<Save className="size-4" />} disabled={!dirty || !!deadlineBad} loading={pending === "save"} onClick={() => setConfirm(true)}>Save changes</Button>
      </div>
      {f.submissions === "closed" && seg.admin.submissions !== "closed" && <Notice tone="warning" className="mt-3" title="Closing submissions">Participants will no longer be able to submit or edit. Teams can&apos;t change members.</Notice>}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Save changes to ${seg.name}?`}
        description="Changes apply immediately to participants and are recorded in the audit log."
        requireReason
        confirmLabel="Save"
        onConfirm={(reason) => run("save", () => api.updateSegmentAdmin(seg.slug, f, reason).then(() => true), "Segment saved").then((r) => r ?? false)}
      />
    </>
  );
}

function PeoplePicker({ people, value, onToggle, empty }: { people: User[]; value: string[]; onToggle: (id: string) => void; empty: string }) {
  if (!people.length) return <p className="p-5 text-sm text-ink/55">{empty}</p>;
  return (
    <ul className="divide-y divide-ink/5">
      {people.map((u) => (
        <li key={u.id}>
          <label className="flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-paper">
            <input type="checkbox" className="size-4 accent-blue" checked={value.includes(u.id)} onChange={() => onToggle(u.id)} />
            <span className="flex-1"><span className="block text-sm font-semibold">{u.name}</span><span className="block text-xs text-ink/55">{u.organization ?? u.email}</span></span>
          </label>
        </li>
      ))}
    </ul>
  );
}
