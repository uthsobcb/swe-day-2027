"use client";

import { useState } from "react";
import { Archive, CalendarClock, Megaphone, Pencil, Pin, Plus, Send, Users } from "lucide-react";
import type { Announcement, Audience } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, Card, ConfirmButton, DemoBanner, EmptyState, Field, Modal, PageHeader, StatusPill, Tabs, inputCls } from "@/components/ui/app-kit";
import { Gate, fromLocalInput, toLocalInput } from "@/features/admin-competition/shared";
import { fmtDateTime } from "@/lib/platform-utils";
import { cn } from "@/lib/accent";
import { DEMO_MODE } from "@/lib/demo-mode";

const audiences: { id: Audience; label: string }[] = [
  { id: "all", label: "All participants" },
  { id: "segment", label: "One segment" },
  { id: "team_leaders", label: "Team leaders" },
  { id: "judges", label: "Judges" },
  { id: "volunteers", label: "Volunteers" },
  { id: "staff", label: "Staff" },
];
type Tab = Announcement["status"];

export default function AnnouncementsPage() {
  return <Gate perm="announcements.manage"><Announcements /></Gate>;
}

function Announcements() {
  const q = useServiceQuery(() => Promise.all([api.listAnnouncements(), api.getSegments({ includeUnpublished: true })]), []);
  const [tab, setTab] = useState<Tab>("published");
  const [editing, setEditing] = useState<Partial<Announcement> | null>(null);
  const { run } = useAction();
  return (
    <>
      <PageHeader eyebrow="Event" title="Announcements" description="Publish updates to participants, judges, volunteers and staff." actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing({})}>New announcement</Button>} />
      <Async q={q}>
        {([list, segs]) => {
          const shown = list.filter((a) => a.status === tab).sort((a, b) => Number(b.pinned) - Number(a.pinned));
          const segName = (s?: string) => segs.find((x) => x.slug === s)?.short ?? s;
          return (
            <>
              <Tabs label="Announcement status" value={tab} onChange={setTab} className="mb-5" tabs={(["published", "scheduled", "draft", "archived"] as Tab[]).map((s) => ({ id: s, label: s[0].toUpperCase() + s.slice(1), count: list.filter((a) => a.status === s).length }))} />
              {shown.length === 0 ? (
                <EmptyState title={`No ${tab} announcements`} icon={<Megaphone className="size-5" />} action={<Button size="sm" onClick={() => setEditing({})}>Write one</Button>} />
              ) : (
                <ul className="space-y-3">
                  {shown.map((a) => (
                    <li key={a.id}>
                      <Card className="p-5">
                        <div className="flex flex-wrap items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <h2 className="font-display flex items-center gap-2 text-lg font-bold">{a.pinned && <Pin className="size-4 text-blue" aria-label="Pinned" />}{a.title}</h2>
                            <p className="mt-1 line-clamp-2 text-sm text-ink/70">{a.message}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink/55">
                              <StatusPill status={a.priority} />
                              <span className="flex items-center gap-1"><Users className="size-3.5" />{audiences.find((x) => x.id === a.audience)?.label}{a.segmentSlug ? `: ${segName(a.segmentSlug)}` : ""}</span>
                              <span>{a.status === "scheduled" ? `Scheduled ${fmtDateTime(a.publishAt)}` : a.publishAt ? `Published ${fmtDateTime(a.publishAt)}` : `Created ${fmtDateTime(a.createdAt)}`}</span>
                              {a.expiresAt && <span>· expires {fmtDateTime(a.expiresAt)}</span>}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {a.status !== "archived" && <Button size="xs" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(a)}>Edit</Button>}
                            {(a.status === "draft" || a.status === "scheduled") && (
                              <ConfirmButton size="xs" icon={<Send className="size-3.5" />} confirm={{ title: `Publish “${a.title}” now?`, description: DEMO_MODE ? "Recipients get an in-app notification immediately (simulated — no email is sent)." : "Recipients get an in-app notification immediately. No email is sent.", confirmLabel: "Publish now" }} onConfirm={() => run("pub", () => api.setAnnouncementStatus(a.id, "published"), "Published")}>Publish now</ConfirmButton>
                            )}
                            {a.status !== "archived" && (
                              <ConfirmButton size="xs" variant="ghost" icon={<Archive className="size-3.5" />} confirm={{ title: `Archive “${a.title}”?`, description: "It disappears from participant feeds.", confirmLabel: "Archive", tone: "danger" }} onConfirm={() => run("arc", () => api.setAnnouncementStatus(a.id, "archived"), "Archived")}>Archive</ConfirmButton>
                            )}
                          </div>
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
              {editing && <Composer initial={editing} segs={segs.map((s) => ({ slug: s.slug, name: s.name }))} onClose={() => setEditing(null)} />}
            </>
          );
        }}
      </Async>
    </>
  );
}

function Composer({ initial, segs, onClose }: { initial: Partial<Announcement>; segs: { slug: string; name: string }[]; onClose: () => void }) {
  const [a, setA] = useState<Partial<Announcement>>({ title: "", message: "", priority: "normal", audience: "all", pinned: false, publishAt: null, expiresAt: null, ...initial });
  const [touched, setTouched] = useState(false);
  const count = useServiceQuery(() => api.audienceCount(a.audience ?? "all", a.segmentSlug), [a.audience, a.segmentSlug]);
  const { run, pending } = useAction();
  const errs = {
    title: !a.title?.trim() ? "Title is required." : null,
    message: !a.message?.trim() ? "Message is required." : null,
    segment: a.audience === "segment" && !a.segmentSlug ? "Choose a segment." : null,
    expiry: a.expiresAt && a.publishAt && a.expiresAt <= a.publishAt ? "Expiry must be after the publish time." : null,
  };
  const valid = !Object.values(errs).some(Boolean);
  const save = async (status: Announcement["status"], msg: string) => {
    setTouched(true);
    if (!valid) return;
    if (status === "scheduled" && !a.publishAt) return;
    const r = await run(status, () => api.saveAnnouncement({ ...a, status, publishAt: status === "published" ? new Date().toISOString() : a.publishAt } as Announcement), msg);
    if (r) onClose();
  };
  const e = (k: keyof typeof errs) => (touched ? errs[k] : null);
  return (
    <Modal open onClose={onClose} size="xl" title={initial.id ? "Edit announcement" : "New announcement"}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="secondary" loading={pending === "draft"} onClick={() => save("draft", "Draft saved")}>Save draft</Button>
        <Button variant="secondary" icon={<CalendarClock className="size-4" />} disabled={!a.publishAt} title={!a.publishAt ? "Set a publish time to schedule" : undefined} loading={pending === "scheduled"} onClick={() => save("scheduled", "Announcement scheduled")}>Schedule</Button>
        <Button icon={<Send className="size-4" />} loading={pending === "published"} onClick={() => save("published", "Announcement published")}>Publish now</Button>
      </>}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Field label="Title" htmlFor="an-t" required error={e("title")}><input id="an-t" className={inputCls} value={a.title} onChange={(x) => setA({ ...a, title: x.target.value })} /></Field>
          <Field label="Message" htmlFor="an-m" required error={e("message")} hint="Plain text. Line breaks are kept.">
            <textarea id="an-m" className={inputCls + " min-h-36"} value={a.message} onChange={(x) => setA({ ...a, message: x.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Priority" htmlFor="an-p">
              <select id="an-p" className={inputCls} value={a.priority} onChange={(x) => setA({ ...a, priority: x.target.value as Announcement["priority"] })}>
                <option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option>
              </select>
            </Field>
            <Field label="Audience" htmlFor="an-a" hint={count.data != null ? `${count.data} recipient${count.data === 1 ? "" : "s"}` : "Counting…"}>
              <select id="an-a" className={inputCls} value={a.audience} onChange={(x) => setA({ ...a, audience: x.target.value as Audience, segmentSlug: undefined })}>
                {audiences.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </Field>
            {a.audience === "segment" && (
              <Field label="Segment" htmlFor="an-s" required error={e("segment")} className="sm:col-span-2">
                <select id="an-s" className={inputCls} value={a.segmentSlug ?? ""} onChange={(x) => setA({ ...a, segmentSlug: x.target.value || undefined })}>
                  <option value="">Choose…</option>{segs.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="Publish at" htmlFor="an-pa" hint="For scheduling. Asia/Dhaka time."><input id="an-pa" type="datetime-local" className={inputCls} value={toLocalInput(a.publishAt ?? null)} onChange={(x) => setA({ ...a, publishAt: fromLocalInput(x.target.value) })} /></Field>
            <Field label="Expires at" htmlFor="an-ex" error={e("expiry")}><input id="an-ex" type="datetime-local" className={inputCls} value={toLocalInput(a.expiresAt ?? null)} onChange={(x) => setA({ ...a, expiresAt: fromLocalInput(x.target.value) })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-4 accent-blue" checked={!!a.pinned} onChange={(x) => setA({ ...a, pinned: x.target.checked })} /> Pin to the top of feeds</label>
        </div>
        <div>
          <p className="mono-label mb-2 text-ink/55">Participant preview</p>
          <article className={cn("rounded-2xl border bg-white p-4", a.priority === "urgent" ? "border-coral" : a.priority === "important" ? "border-ink" : "border-ink/15")}>
            <div className="flex items-center gap-2">{a.pinned && <Pin className="size-3.5 text-blue" />}{a.priority !== "normal" && <StatusPill status={a.priority} />}<span className="text-xs text-ink/50">just now</span></div>
            <h3 className="font-display mt-2 text-lg font-bold">{a.title || "Announcement title"}</h3>
            <p className="mt-1 text-sm whitespace-pre-line text-ink/75">{a.message || "Your message appears here."}</p>
          </article>
          <DemoBanner className="mt-3">Delivery is simulated: recipients get an in-app notification. No email or SMS is sent.</DemoBanner>
        </div>
      </div>
    </Modal>
  );
}
