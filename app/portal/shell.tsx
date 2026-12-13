"use client";
import { Award, Bell, CalendarDays, FileText, Home, LayoutGrid, Medal, Ticket, Trophy, User, Users, Wallet } from "lucide-react";
import { AppShell, type NavGroup, type NavItem } from "@/components/shell/AppShell";
import { isParticipantRole } from "@/config";

const groups: NavGroup[] = [
  { items: [
    { href: "/portal", label: "Dashboard", icon: Home, exact: true },
    { href: "/portal/ticket", label: "My ticket", icon: Ticket },
    { href: "/portal/payment", label: "Payment", icon: Wallet },
    { href: "/portal/segments", label: "My segments", icon: LayoutGrid },
    { href: "/portal/teams", label: "Teams", icon: Users },
    { href: "/portal/submissions", label: "Submissions", icon: FileText },
    { href: "/portal/schedule", label: "Schedule", icon: CalendarDays },
  ] },
  { label: "Updates", items: [
    { href: "/portal/notifications", label: "Notifications", icon: Bell },
    { href: "/portal/results", label: "Results", icon: Trophy },
    { href: "/portal/certificates", label: "Certificates", icon: Award },
    { href: "/portal/profile", label: "Profile", icon: User },
  ] },
];
const mobile: NavItem[] = [
  { href: "/portal", label: "Home", icon: Home, exact: true },
  { href: "/portal/ticket", label: "Ticket", icon: Ticket },
  { href: "/portal/segments", label: "Segments", icon: Medal },
  { href: "/portal/submissions", label: "Submit", icon: FileText },
  { href: "/portal/profile", label: "Profile", icon: User },
];

export function PortalShell({ children }: { children: React.ReactNode }) {
  return <AppShell app="portal" title="Participant Portal" groups={groups} mobileNav={mobile} allow={isParticipantRole}>{children}</AppShell>;
}
