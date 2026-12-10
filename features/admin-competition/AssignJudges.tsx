"use client";

import { useState } from "react";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Avatar, Button, EmptyState, Modal, Notice, Progress } from "@/components/ui/app-kit";

/** Assign judges to one or more submissions. Only judges scoped to every selected segment are offered. */
export function AssignJudges({ open, onClose, submissions, onDone }: { open: boolean; onClose: () => void; submissions: { id: string; segmentSlug: string; title: string }[]; onDone?: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const q = useServiceQuery(() => (open ? api.listJudges() : Promise.resolve([])), [open]);
  const { run, pending } = useAction();
  const slugs = [...new Set(submissions.map((s) => s.segmentSlug))];
  const close = () => { setPicked([]); onClose(); };
  return (
    <Modal
      open={open}
      onClose={close}
      title={`Assign judges to ${submissions.length === 1 ? `“${submissions[0].title}”` : `${submissions.length} submissions`}`}
      description="Judges see assigned work in the judge portal. Existing assignments are kept."
      footer={<>
        <Button variant="secondary" onClick={close}>Cancel</Button>
        <Button disabled={!picked.length} loading={pending === "assign"} onClick={async () => { const r = await run("assign", async () => { await api.assignJudges(submissions.map((s) => s.id), picked); return true; }, `Assigned ${picked.length} judge(s)`); if (r) { onDone?.(); close(); } }}>Assign</Button>
      </>}
    >
      <Async q={q}>
        {(judges) => {
          const eligible = judges.filter((j) => slugs.every((s) => j.segmentSlugs.includes(s)));
          if (!eligible.length) return <EmptyState title="No eligible judges">No judge is scoped to {slugs.length > 1 ? "all selected segments" : "this segment"}. Add judges to the segment in its settings.</EmptyState>;
          return (
            <>
              {slugs.length > 1 && <Notice tone="info" className="mb-3">Showing judges scoped to all {slugs.length} selected segments.</Notice>}
              <ul className="space-y-2">
                {eligible.map((j) => (
                  <li key={j.userId}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-ink/10 bg-white px-4 py-3 has-[:checked]:border-ink has-[:checked]:bg-yellow/30">
                      <input type="checkbox" className="size-4 accent-blue" checked={picked.includes(j.userId)} onChange={() => setPicked((p) => (p.includes(j.userId) ? p.filter((x) => x !== j.userId) : [...p, j.userId]))} />
                      <Avatar name={j.name} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{j.name}</span>
                        <span className="block text-xs text-ink/55">{j.organization} · {j.completed}/{j.assigned} evaluated</span>
                        <Progress value={j.completed} max={j.assigned || 1} className="mt-1 h-1.5" label={`${j.name} progress`} />
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink/55">Check for conflicts of interest (e.g. a judge supervising a team) before assigning.</p>
            </>
          );
        }}
      </Async>
    </Modal>
  );
}
