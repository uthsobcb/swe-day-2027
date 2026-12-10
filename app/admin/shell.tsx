"use client";
import {
  Activity, Award, BarChart3, CalendarDays, ClipboardList, CreditCard, FileText, Gavel, LayoutDashboard, LayoutGrid, Megaphone, QrCode,
  ScrollText, Settings, Ticket, Trophy, UserCog, Users, UsersRound,
} from "lucide-react";
import { AppShell, type NavGroup } from "@/components/shell/AppShell";
import { isStaffRole } from "@/config";

const groups: NavGroup[] = [
  { items: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true, roles: ["coordinator", "admin", "super_admin"] },
    { href: "/admin/live", label: "Live operations", icon: Activity, perm: "tickets.verify" },
  ] },
  { label: "Participants", items: [
    { href: "/admin/registrations", label: "Registrations", icon: ClipboardList, perm: "participants.view" },
    { href: "/admin/participants", label: "Participants", icon: Users, perm: "participants.view" },
    { href: "/admin/payments", label: "Payments", icon: CreditCard, perm: "payments.manage" },
    { href: "/admin/tickets", label: "Tickets", icon: Ticket, perm: "participants.edit" },
    { href: "/admin/check-in", label: "Check-in", icon: QrCode, perm: "tickets.verify" },
  ] },
  { label: "Competitions", items: [
    { href: "/admin/segments", label: "Segments", icon: LayoutGrid, perm: "segments.manage" },
    { href: "/admin/teams", label: "Teams", icon: UsersRound, perm: "segments.manage" },
    { href: "/admin/submissions", label: "Submissions", icon: FileText, perm: "submissions.review" },
    { href: "/admin/judges", label: "Judges", icon: Gavel, perm: "judges.assign" },
    { href: "/admin/results", label: "Results", icon: Trophy, perm: "results.publish" },
  ] },
  { label: "Event", items: [
    { href: "/admin/announcements", label: "Announcements", icon: Megaphone, perm: "announcements.manage" },
    { href: "/admin/schedule", label: "Schedule", icon: CalendarDays, perm: "segments.manage" },
    { href: "/admin/certificates", label: "Certificates", icon: Award, perm: "results.publish" },
  ] },
  { label: "System", items: [
    { href: "/admin/reports", label: "Reports", icon: BarChart3, perm: "records.export" },
    { href: "/admin/staff", label: "Staff & roles", icon: UserCog, perm: "staff.manage" },
    { href: "/admin/audit-logs", label: "Audit logs", icon: ScrollText, perm: "records.export" },
    { href: "/admin/settings", label: "Settings", icon: Settings, roles: ["admin", "super_admin"] },
  ] },
];


export function AdminShell({ children }: { children: React.ReactNode }) {
  return <AppShell app="admin" title="Admin Panel" groups={groups} allow={isStaffRole} search>{children}</AppShell>;
}
