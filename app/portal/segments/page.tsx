"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Plus, Users } from "lucide-react";
import { api, type ParticipantSegment, type SegmentView } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, ConfirmButton, EmptyState, Modal, PageHeader, StatusPill, Chip } from "@/components/ui/app-kit";
import { accentStyle } from "@/lib/accent";
import { categoryLabel } from "@/config/segments";
import { event } from "@/config/event";
import { kindLabel } from "@/features/portal-competition/shared";

const groups: { id: string; label: string; match: string[] }[] = [
  { id: "active", label: "Registered & approved", match: ["registered", "approved"] },
  { id: "pending", label: "Pending approval", match: ["pending_approval"] },
  { id: "interested", label: "Interested", match: ["interested"] },
  { id: "done", label: "Completed", match: ["completed", "disqualified"] },
];

export default function SegmentsPage() {
  const { participant } = useSession();
  const pid = participant?.id ?? "";
  const mine = useServiceQuery(() => api.getParticipantSegments(pid), [pid]);
  const [browse, setBrowse] = useState(false);

  return (
    <>
      <PageHeader
        eyebrow="My segments"
        title="Your festival line-up"
        description="Everything you've signed up for. Open a segment to see your checklist, team, submission and schedule."
        actions={<Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setBrowse(true)}>Browse more segments</Button>}
      />
      <Async
        q={mine}
        empty={(d) => d.length === 0 && (
          <EmptyState title="No segments yet" action={<Button onClick={() => setBrowse(true)}>Browse segments</Button>}>
            Pick hackathons, research, sports, culture and more.
          </EmptyState>
        )}
      >
        {(list) => (
          <div className="space-y-8">
            {groups.map((g) => {
              const items = list.filter((s) => g.match.includes(s.registration.status));
              if (!items.length) return null;
              return (
                <section key={g.id} aria-labelledby={`g-${g.id}`}>
                  <h2 id={`g-${g.id}`} className="font-display mb-3 text-lg font-bold">{g.label} <span className="text-ink/40">· {items.length}</span></h2>
                  <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {items.map((s) => <li key={s.slug}><SegmentCard s={s} pid={pid} /></li>)}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </Async>
      <BrowseModal open={browse} onClose={() => setBrowse(false)} pid={pid} mine={mine.data ?? []} />
    </>
  );
}

function SegmentCard({ s, pid }: { s: ParticipantSegment; pid: string }) {
  const { run } = useAction();
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-ink bg-white shadow-[var(--shadow-hard-sm)]">
      <Link href={`/portal/segments/${s.slug}`} className="group block p-5" style={accentStyle(s.accent)}>
        <p className="mono-label opacity-75">{categoryLabel(s.category)}</p>
        <h3 className="font-display mt-1 flex items-center justify-between gap-2 text-2xl font-bold">
          {s.name}
          <ArrowRight className="size-5 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
        </h3>
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap gap-2">
          <StatusPill status={s.registration.status} />
          <Chip>{kindLabel(s)}</Chip>
          {s.team && <Chip><Users className="size-3" aria-hidden /> {s.team.name}</Chip>}
          {s.submission && <StatusPill status={s.submission.status} />}
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button href={`/portal/segments/${s.slug}`} size="sm">Open workspace</Button>
          <ConfirmButton
            variant="ghost"
            size="sm"
            confirm={{ title: `Withdraw from ${s.name}?`, description: s.team ? "You're in a team for this segment. Leave the team first." : "You can register again later while registration is open.", confirmLabel: "Withdraw", tone: "danger" }}
            onConfirm={() => run("withdraw", () => api.withdrawFromSegment(pid, s.slug), `Withdrawn from ${s.name}`)}
          >
            Withdraw
          </ConfirmButton>
        </div>
      </div>
    </article>
  );
}

function BrowseModal({ open, onClose, pid, mine }: { open: boolean; onClose: () => void; pid: string; mine: ParticipantSegment[] }) {
  const all = useServiceQuery(() => (open ? api.getSegments() : Promise.resolve([] as SegmentView[])), [open]);
  const { run, pending } = useAction();
  const [pick, setPick] = useState<SegmentView | null>(null);
  const payOpts = useServiceQuery(() => api.getPaymentOptions(), []);
  const fees = event.registration.fees;
  // Display only; the server decides the actual charge (and reports it back as feeDue).
  const pickFee = pick && payOpts.data?.paymentRequired && fees && !fees.freeSegments.includes(pick.slug) && !fees.chargedOnApproval.includes(pick.slug) ? fees.perSegment : 0;
  const taken = new Set(mine.map((m) => m.slug));
  return (
    <>
      <Modal open={open && !pick} onClose={onClose} title="Browse segments" description="Register interest in more segments. Organizers confirm participation." size="lg">
        <Async q={all}>
          {(list) => (
            <ul className="grid gap-3 sm:grid-cols-2">
              {list.map((s) => {
                const isMine = taken.has(s.slug);
                const openReg = s.admin.registration === "open";
                return (
                  <li key={s.slug} className="flex flex-col gap-2 rounded-2xl border border-ink/15 bg-white p-4">
                    <div className="flex items-center gap-2">
                      <span className="size-3 rounded-full border border-ink/30" style={accentStyle(s.accent)} aria-hidden />
                      <h3 className="font-bold">{s.name}</h3>
                    </div>
                    <p className="line-clamp-2 text-sm text-ink/65">{s.description}</p>
                    <div className="mt-auto pt-1">
                      {isMine ? <StatusPill status="registered" label="Already yours" /> : openReg ? (
                        <Button size="sm" variant="secondary" onClick={() => setPick(s)}>Register</Button>
                      ) : <StatusPill status="closed" label="Registration not open" />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Async>
      </Modal>
      <Modal
        open={!!pick}
        onClose={() => setPick(null)}
        title={`Register for ${pick?.name ?? ""}?`}
        description={`${pickFee ? `This adds ৳${pickFee}, payable from your Payment page; the segment is confirmed once the payment is verified. ` : ""}Your registration will be pending until organizers approve it. Rules, eligibility and team sizes will be published in the segment workspace.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPick(null)}>Cancel</Button>
            <Button
              loading={pending === "reg"}
              onClick={async () => {
                if (!pick) return;
                const r = await run("reg", () => api.registerForSegment(pid, pick.slug), (x) => x.feeDue ? `Registered for ${pick.name}. Pay ৳${x.feeDue} from the Payment page to complete it.` : `Registered for ${pick.name}. Pending approval.`);
                if (r) { setPick(null); onClose(); }
              }}
            >
              Confirm registration
            </Button>
          </>
        }
      />
    </>
  );
}
