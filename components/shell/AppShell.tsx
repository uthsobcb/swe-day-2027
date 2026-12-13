"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Bell, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X, type LucideIcon } from "lucide-react";
import type { Permission, Role } from "@/types/platform";
import { roleHome, roleLabel } from "@/config";
import { useDemoStore } from "@/stores/demo-store";
import { useSession, useServiceQuery } from "@/hooks/use-service";
import { api } from "@/services";
import { Avatar, Button, DemoStoreHydrator, LoadingBlock, PermissionDenied, inputCls, labelFor, StatusPill } from "@/components/ui/app-kit";
import { Toaster } from "@/components/ui/toast";
import { DemoSwitcher } from "./DemoSwitcher";
import { DEMO_MODE } from "@/lib/demo-mode";
import { Logo } from "@/components/ui/primitives";
import { cn } from "@/lib/accent";

export type NavItem = { href: string; label: string; icon: LucideIcon; perm?: Permission; roles?: Role[]; exact?: boolean };
export type NavGroup = { label?: string; items: NavItem[] };

type Props = {
  app: "portal" | "admin" | "judge";
  title: string;
  groups: NavGroup[];
  mobileNav?: NavItem[];
  allow: (role: Role) => boolean;
  search?: boolean;
  children: ReactNode;
};

/** Live unread count: polled every 60 s and on navigation (the spec's polling, no websockets). */
function useUnreadCount(on: boolean, pathname: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () => fetch("/api/v1/notifications/unread-count", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((j) => live && j && setN(j.data?.count ?? j.count ?? 0)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => { live = false; clearInterval(t); };
  }, [on, pathname]);
  return n;
}

const crumbLabel = (seg: string) =>
  /^[a-z]+-\d+$|^p-\d+|^sub-|^team-|^reg-/.test(seg) ? "Detail" : labelFor(seg.replace(/-/g, "_")).replace(/\b(Ai|Ctf|Qr|Swe)\b/g, (w) => w.toUpperCase());

export function AppShell({ app, title, groups, mobileNav, allow, search, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrated, user, permissions } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const demoUnread = useDemoStore((s) => (user ? s.db.notifications.filter((n) => n.userId === user.id && !n.read).length : 0));
  const liveUnread = useUnreadCount(!DEMO_MODE && !!user, pathname);
  const notifications = DEMO_MODE ? demoUnread : liveUnread;

  useEffect(() => setDrawer(false), [pathname]);

  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => (!i.perm || permissions.includes(i.perm) || user?.role === "super_admin") && (!i.roles || (user && i.roles.includes(user.role)))) }))
    .filter((g) => g.items.length);
  const isActive = (i: NavItem) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/"));
  const crumbs = pathname.split("/").filter(Boolean);

  const nav = (compact: boolean) => (
    <nav aria-label={`${title} navigation`} className="flex-1 overflow-y-auto px-3 py-4">
      {visible.map((g, gi) => (
        <div key={gi} className="mb-4">
          {g.label && !compact && <p className="mb-1 px-3 text-[11px] font-bold tracking-widest text-ink/40 uppercase">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const on = isActive(i);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    aria-current={on ? "page" : undefined}
                    title={compact ? i.label : undefined}
                    className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors", on ? "bg-ink text-paper" : "text-ink/70 hover:bg-ink/5 hover:text-ink", compact && "justify-center px-0")}
                  >
                    <i.icon className={cn("size-[18px] shrink-0", on && "text-yellow")} aria-hidden />
                    {!compact && <span className="truncate">{i.label}</span>}
                    {compact && <span className="sr-only">{i.label}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  // Children stay in the tree while the store hydrates (lets Next validate instant navigation);
  // they're hidden until hydration, then auth/role gates apply.
  let body: ReactNode = children;
  if (!hydrated)
    body = (
      <>
        <LoadingBlock rows={5} label="Loading your workspace" />
        <div hidden>{children}</div>
      </>
    );
  else if (!user)
    // Signed out: no workspace chrome (its nav would only lead back to this screen).
    return (
      <main id="app-main" className="grid min-h-svh place-items-center bg-paper px-4">
        <DemoStoreHydrator />
        <div className="max-w-md text-center">
          <Link href="/" aria-label="SWE-DAY 2027 public site" className="mb-8 inline-block"><Logo className="w-16" priority /></Link>
          <p className="mono-label text-blue">Session expired</p>
          <h1 className="font-display mt-2 text-3xl font-bold">You&apos;re signed out</h1>
          <p className="mt-2 text-ink/65">Log in again to continue.{DEMO_MODE ? " Your demo data is still here." : ""}</p>
          <div className="mt-6 flex justify-center gap-2">
            <Button href={`/login?next=${encodeURIComponent(pathname)}`}>Log in</Button>
            <Button variant="secondary" href="/">Back to site</Button>
          </div>
        </div>
      </main>
    );
  else if (!allow(user.role)) body = <PermissionDenied action={<Button href={roleHome[user.role]}>Go to my workspace</Button>}>As a {roleLabel[user.role].toLowerCase()}, you can&apos;t open the {title.toLowerCase()}.</PermissionDenied>;

  return (
    <div className="min-h-svh bg-paper">
      <DemoStoreHydrator />
      <a href="#app-main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-yellow focus:px-4 focus:py-2 focus:font-bold">Skip to content</a>

      {/* Desktop sidebar */}
      <aside className={cn("fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-ink/10 bg-white transition-[width] duration-200 lg:flex print:hidden", collapsed ? "w-[72px]" : "w-64")}>
        <div className={cn("flex h-16 items-center gap-2 border-b border-ink/10", collapsed ? "justify-center" : "px-5")}>
          <Link href="/" aria-label="SWE-DAY 2027 public site" className="shrink-0"><Logo className={collapsed ? "w-10" : "w-14"} priority /></Link>
          {!collapsed && <span className="font-display text-sm leading-tight font-bold">SWE-DAY 2027<span className="block text-xs font-medium text-ink/55">{title}</span></span>}
        </div>
        {nav(collapsed)}
        <button onClick={() => setCollapsed((v) => !v)} className="m-3 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-ink/60 hover:bg-ink/5" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <><PanelLeftClose className="size-[18px]" /> Collapse</>}
        </button>
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={`${title} menu`}>
          <button className="absolute inset-0 bg-ink/50" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <aside className="enter-fade absolute inset-y-0 left-0 flex w-72 flex-col bg-white">
            <div className="flex h-16 items-center justify-between border-b border-ink/10 px-5">
              <span className="font-display font-bold">{title}</span>
              <button onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded-full p-2 hover:bg-ink/5"><X className="size-5" /></button>
            </div>
            {nav(false)}
          </aside>
        </div>
      )}

      <div className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-[72px]" : "lg:pl-64")}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink/10 bg-paper/90 px-4 backdrop-blur sm:px-6 print:hidden">
          <button onClick={() => setDrawer(true)} className="-ml-1 rounded-full p-2 hover:bg-ink/5 lg:hidden" aria-label="Open menu"><Menu className="size-5" /></button>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
            <ol className="flex items-center gap-1 text-sm text-ink/55">
              {crumbs.map((c, i) => {
                const href = "/" + crumbs.slice(0, i + 1).join("/");
                const last = i === crumbs.length - 1;
                return (
                  <li key={href} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="size-3.5" aria-hidden />}
                    {last ? <span aria-current="page" className="font-semibold text-ink">{crumbLabel(c)}</span> : <Link href={href} className="hover:text-ink">{crumbLabel(c)}</Link>}
                  </li>
                );
              })}
            </ol>
          </nav>
          <span className="font-display font-bold md:hidden">{title}</span>
          <div className="ml-auto flex items-center gap-2">
            {search && user && allow(user.role) && <GlobalSearch onPick={(id) => router.push(`/admin/registrations/${id}`)} />}
            {DEMO_MODE && <DemoSwitcher />}
            {app === "portal" && user && (
              <Link href="/portal/notifications" className="relative rounded-full p-2 hover:bg-ink/5" aria-label={`Notifications, ${notifications} unread`}>
                <Bell className="size-5" />
                {notifications > 0 && <span className="absolute top-0.5 right-0.5 grid min-w-4 place-items-center rounded-full bg-coral px-1 text-[10px] font-bold">{notifications}</span>}
              </Link>
            )}
            {user && <UserMenu name={user.name} image={user.image} role={roleLabel[user.role]} app={app} />}
          </div>
        </header>

        <main id="app-main" className={cn("mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8", mobileNav && "pb-28 lg:pb-8")}>
          <Suspense fallback={<LoadingBlock rows={5} label="Loading" />}>{body}</Suspense>
        </main>
      </div>

      {mobileNav && hydrated && user && allow(user.role) && (
        <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden">
          <ul className="grid grid-cols-5">
            {mobileNav.map((i) => {
              const on = isActive(i);
              return (
                <li key={i.href}>
                  <Link href={i.href} aria-current={on ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold", on ? "text-ink" : "text-ink/50")}>
                    <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", on && "bg-yellow")}><i.icon className="size-5" aria-hidden /></span>
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <Toaster />
    </div>
  );
}

function UserMenu({ name, image, role, app }: { name: string; image?: string; role: string; app: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 rounded-full p-0.5 hover:bg-ink/5" aria-label={`Account menu for ${name}`}>
        <Avatar name={name} src={image} size={34} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-ink/15 bg-white p-2 shadow-xl" onMouseLeave={() => setOpen(false)}>
          <div className="border-b border-ink/10 px-3 pt-1 pb-2.5">
            <p className="truncate text-sm font-bold">{name}</p>
            <p className="text-xs text-ink/55">{role}</p>
          </div>
          {app === "portal" && <Link role="menuitem" href="/portal/profile" className="mt-1 block rounded-lg px-3 py-2 text-sm hover:bg-paper" onClick={() => setOpen(false)}>Profile & settings</Link>}
          <Link role="menuitem" href="/" className="block rounded-lg px-3 py-2 text-sm hover:bg-paper">Public website</Link>
          <button
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-[#b3261e] hover:bg-coral/10"
            onClick={async () => {
              await api.logout().catch(() => useDemoStore.setState({ session: { userId: null } }));
              router.push("/login");
            }}
          >
            <LogOut className="size-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

function GlobalSearch({ onPick }: { onPick: (participantId: string) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const res = useServiceQuery(() => (q.trim().length >= 2 ? api.searchParticipants(q) : Promise.resolve([])), [q]);
  return (
    <div className="relative hidden sm:block">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink/40" aria-hidden />
      <input
        type="search"
        role="combobox"
        aria-expanded={open && q.length >= 2}
        aria-controls="global-search-results"
        aria-label="Search participants by name, registration ID, student ID or email"
        placeholder="Search participants…"
        className={cn(inputCls, "w-56 py-2 pl-9 xl:w-72")}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && q.trim().length >= 2 && (
        <ul id="global-search-results" role="listbox" className="absolute right-0 z-40 mt-2 max-h-96 w-80 overflow-y-auto rounded-2xl border border-ink/15 bg-white p-1.5 shadow-xl">
          {res.loading && !res.data && <li className="px-3 py-2 text-sm text-ink/55">Searching…</li>}
          {res.error && <li className="px-3 py-2 text-sm text-[#b3261e]">{res.error.message}</li>}
          {res.data?.length === 0 && <li className="px-3 py-2 text-sm text-ink/55">No participants match “{q}”.</li>}
          {res.data?.map((p) => (
            <li key={p.id} role="option" aria-selected={false}>
              <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-paper" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); setQ(""); onPick(p.id); }}>
                <Avatar name={p.fullName} size={30} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{p.fullName}</span><span className="block font-mono text-xs text-ink/55">{p.ref} · {p.studentId}</span></span>
                <StatusPill status={p.ticketStatus} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
