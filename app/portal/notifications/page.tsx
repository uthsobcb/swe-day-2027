"use client";

import Link from "next/link";
import { useState } from "react";
import { Award, Bell, CalendarDays, CheckCheck, CreditCard, FileText, LayoutGrid, Megaphone, Trophy, Users } from "lucide-react";
import type { NotificationKind } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Button, EmptyState, PageHeader, StatusPill, inputCls } from "@/components/ui/app-kit";
import { cn } from "@/lib/accent";
import { fmtDateTime, timeAgo } from "@/lib/platform-utils";

const kinds: Record<NotificationKind, { label: string; icon: typeof Bell }> = {
  announcement: { label: "Announcements", icon: Megaphone },
  segment: { label: "Segments", icon: LayoutGrid },
  team_invite: { label: "Team invites", icon: Users },
  submission: { label: "Submissions", icon: FileText },
  schedule: { label: "Schedule", icon: CalendarDays },
  payment: { label: "Registration & payment", icon: CreditCard },
  results: { label: "Results", icon: Trophy },
  certificate: { label: "Certificates", icon: Award },
};

export default function NotificationsPage() {
  const { user } = useSession();
  const uid = user?.id ?? "";
  const q = useServiceQuery(() => api.getNotifications(uid), [uid]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [kind, setKind] = useState<NotificationKind | "">("");
  const { run, pending } = useAction();
  const unread = q.data?.filter((n) => !n.read) ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Notifications"
        title="What's new"
        actions={<Button variant="secondary" icon={<CheckCheck className="size-4" />} disabled={!unread.length} loading={pending === "all"} onClick={() => run("all", () => api.markNotificationsRead(unread.map((n) => n.id)), "All caught up")}>Mark all read</Button>}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Read filter" className="flex rounded-full border border-ink/15 bg-white p-1">
          {(["all", "unread"] as const).map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", filter === f ? "bg-ink text-paper" : "text-ink/60")}>
              {f === "all" ? "All" : `Unread (${unread.length})`}
            </button>
          ))}
        </div>
        <select aria-label="Filter by type" className={inputCls + " w-auto py-2"} value={kind} onChange={(e) => setKind(e.target.value as NotificationKind | "")}>
          <option value="">All types</option>
          {Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <Async q={q}>
        {(all) => {
          const list = all.filter((n) => (filter === "all" || !n.read) && (!kind || n.kind === kind));
          if (!list.length) return <EmptyState icon={<Bell className="size-5" />} title={all.length ? "Nothing matches" : "No notifications yet"}>{filter === "unread" ? "You're all caught up." : "Updates about your registration, teams and submissions land here."}</EmptyState>;
          return (
            <ul className="space-y-2">
              {list.map((n) => {
                const K = kinds[n.kind].icon;
                const body = (
                  <>
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl border", n.priority === "urgent" ? "border-coral bg-coral/30" : n.priority === "important" ? "border-ink/20 bg-yellow" : "border-ink/10 bg-paper")} aria-hidden><K className="size-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={cn("font-semibold", !n.read && "font-bold")}>{n.title}</span>
                        {n.priority !== "normal" && <StatusPill status={n.priority} />}
                        {!n.read && <span className="size-2 rounded-full bg-blue" aria-label="Unread" />}
                      </span>
                      <span className="mt-0.5 block text-sm text-ink/65">{n.body}</span>
                      <span className="mt-1 block text-xs text-ink/45" title={fmtDateTime(n.at)}>{timeAgo(n.at)}</span>
                    </span>
                  </>
                );
                return (
                  <li key={n.id} className={cn("flex items-start gap-3 rounded-2xl border p-4", n.read ? "border-ink/10 bg-white" : "border-ink/25 bg-ice/40")}>
                    {n.href ? (
                      <Link href={n.href} className="flex min-w-0 flex-1 items-start gap-3" onClick={() => !n.read && api.markNotificationsRead([n.id]).catch(() => {})}>{body}</Link>
                    ) : <div className="flex min-w-0 flex-1 items-start gap-3">{body}</div>}
                    {!n.read && <Button size="xs" variant="ghost" onClick={() => run(n.id, () => api.markNotificationsRead([n.id]))}>Mark read</Button>}
                  </li>
                );
              })}
            </ul>
          );
        }}
      </Async>
    </>
  );
}
