"use client";
import { ClipboardCheck, LayoutDashboard } from "lucide-react";
import { AppShell, type NavGroup } from "@/components/shell/AppShell";

const groups: NavGroup[] = [{ items: [
  { href: "/judge", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/judge/evaluations", label: "My evaluations", icon: ClipboardCheck },
] }];

export function JudgeShell({ children }: { children: React.ReactNode }) {
  return <AppShell app="judge" title="Judge Portal" groups={groups} allow={(r) => r === "judge" || r === "super_admin"}>{children}</AppShell>;
}
