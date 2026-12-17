"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { nav } from "@/config/navigation";
import { Logo } from "@/components/ui/primitives";
import { Magnetic } from "@/components/animations/motion-kit";
import { lenisRef, scrollToId } from "@/lib/lenis";
import { cn } from "@/lib/accent";
import { Avatar, DemoStoreHydrator } from "@/components/ui/app-kit";
import { useSession } from "@/hooks/use-service";
import { roleHome } from "@/config";

export function Navbar() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [showMobileCta, setShowMobileCta] = useState(false);
  const [active, setActive] = useState("top");
  const [open, setOpen] = useState(false);
  const { user } = useSession();
  const home = user ? roleHome[user.role] : "/login";
  const firstName = user?.name.split(" ")[0];

  useMotionValueEvent(scrollY, "change", (y) => {
    setScrolled(y > 80);
    setShowMobileCta(y > 600);
  });

  // Active section indicator
  useEffect(() => {
    if (!isHome) return;
    const els = nav.map((n) => document.getElementById(n.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [isHome]);

  // Lock scroll + Escape for mobile menu
  useEffect(() => {
    if (!open) return;
    lenisRef.current?.stop();
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => {
      lenisRef.current?.start();
      document.documentElement.style.overflow = "";
      removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Off the homepage, page headers can be dark: always use the solid pill.
  const compact = scrolled || !isHome;

  const go = (e: React.MouseEvent, id: string) => {
    setOpen(false);
    if (isHome && scrollToId(id)) e.preventDefault();
  };

  return (
    <>
      <DemoStoreHydrator />
      <motion.header
        initial={{ y: -100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3"
      >
        <nav
          aria-label="Primary"
          className={cn(
            "flex w-full items-center justify-between gap-4 rounded-full border-[2.5px] transition-all duration-500 ease-[var(--ease-out-expo)]",
            compact
              ? "max-w-5xl border-ink bg-paper/90 py-1.5 pl-3 pr-1.5 shadow-hard-sm backdrop-blur-md"
              : "max-w-[1400px] border-transparent bg-transparent py-3 pl-2 pr-2",
          )}
        >
          <Link href="/" onClick={(e) => go(e, "top")} className="shrink-0" aria-label="SWE-DAY 2027 home">
            <Logo className={cn("transition-all duration-500", compact ? "w-16" : "w-20 md:w-24")} priority />
          </Link>

          <ul className="hidden items-center gap-1 lg:flex">
            {nav.map((n) => {
              const on = isHome && active === n.id;
              return (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    onClick={(e) => go(e, n.id)}
                    aria-current={on ? "location" : undefined}
                    className="group relative block overflow-hidden rounded-full px-3.5 py-2 text-sm font-semibold"
                  >
                    {on && (
                      <motion.span layoutId="nav-pill" className="absolute inset-0 -z-10 rounded-full bg-ink" transition={{ type: "spring", stiffness: 380, damping: 30 }} />
                    )}
                    <span className={cn("relative block transition-transform duration-300 group-hover:-translate-y-full", on && "text-paper")}>{n.label}</span>
                    <span aria-hidden className={cn("absolute inset-x-3.5 top-full block py-0 text-blue transition-transform duration-300 group-hover:-translate-y-[calc(100%+0.5rem)]", on && "text-yellow")}>
                      {n.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-2">
            {user ? (
              <Link
                href={home}
                aria-label={`Go to dashboard, signed in as ${user.name}`}
                className="flex h-11 items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper p-1 font-display text-sm font-bold shadow-hard-sm sm:pr-4"
              >
                <Avatar name={user.name} src={user.image} size={30} />
                <span className="hidden max-w-[10ch] truncate sm:block">{firstName}</span>
              </Link>
            ) : (
            <>
            <Link href="/login" className="hidden rounded-full px-3 py-2 text-sm font-semibold hover:bg-ink/5 md:block">
              Log in
            </Link>
            <div className="hidden sm:block"><Magnetic>
              <Link
                href="/register"
                className="group inline-flex h-11 items-center gap-2 rounded-full border-[2.5px] border-ink bg-yellow px-5 font-display text-sm font-bold shadow-hard-sm transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
              >
                Register Now
                <ArrowUpRight className="size-4 transition-transform group-hover:rotate-45" />
              </Link>
            </Magnetic></div>
            </>
            )}
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="grid size-11 place-items-center rounded-full border-[2.5px] border-ink bg-paper lg:hidden"
              aria-label="Open menu"
              aria-expanded={open}
              aria-controls="mobile-menu"
            >
              <Menu className="size-5" />
            </button>
          </div>
        </nav>
      </motion.header>

      {/* Fullscreen mobile menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            className="on-dark fixed inset-0 z-[60] flex flex-col bg-blue text-paper grain"
            initial={{ clipPath: "circle(0% at calc(100% - 2.5rem) 2.5rem)" }}
            animate={{ clipPath: "circle(150% at calc(100% - 2.5rem) 2.5rem)" }}
            exit={{ clipPath: "circle(0% at calc(100% - 2.5rem) 2.5rem)" }}
            transition={{ duration: 0.6, ease: [0.7, 0, 0.2, 1] }}
          >
            <div className="flex items-center justify-between p-4">
              <span className="mono-label">Menu / SWE-DAY 2027</span>
              <button autoFocus onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-full border-[2.5px] border-paper" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {/* ponytail: min-h-0 + overflow lets 7 links scroll on short phones instead of clipping */}
            <ul className="flex min-h-0 flex-1 flex-col justify-center gap-1 overflow-y-auto px-6 py-2">
              {nav.map((n, i) => (
                <motion.li key={n.id} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 + i * 0.05 }}>
                  <Link href={n.href} onClick={(e) => go(e, n.id)} className="font-display flex items-baseline gap-3 text-[clamp(1.9rem,min(11vw,6.5svh),4.5rem)] font-bold leading-[1.05] hover:text-yellow">
                    <span className="mono-label text-paper/60">0{i + 1}</span>
                    {n.label}
                  </Link>
                </motion.li>
              ))}
            </ul>
            <div className="p-4 sm:p-6">
              {user ? (
                <Link href={home} onClick={() => setOpen(false)} className="font-display flex h-14 items-center gap-3 rounded-full border-[2.5px] border-ink bg-yellow p-1.5 pr-6 font-bold text-ink shadow-hard sm:h-16">
                  <Avatar name={user.name} src={user.image} size={40} />
                  <span className="min-w-0 flex-1 truncate text-lg">{user.name}</span>
                  <span className="shrink-0 text-sm">Dashboard</span>
                  <ArrowUpRight className="size-4 shrink-0" />
                </Link>
              ) : (
                <>
                  <Link href="/register" onClick={() => setOpen(false)} className="font-display flex h-14 items-center justify-center rounded-full border-[2.5px] border-ink bg-yellow text-xl font-bold text-ink shadow-hard sm:h-16">
                    Register Now
                  </Link>
                  <Link href="/login" onClick={() => setOpen(false)} className="mt-3 flex h-12 items-center justify-center rounded-full border-[2.5px] border-paper/60 font-semibold">
                    Log in to the portal
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent mobile registration CTA */}
      <AnimatePresence>
        {showMobileCta && !user && pathname !== "/register" && !open && (
          <motion.div
            className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 sm:hidden"
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
          >
            <Link href="/register" className="font-display flex h-12 items-center gap-2 rounded-full border-[2.5px] border-ink bg-yellow px-6 text-sm font-bold shadow-hard-sm">
              Register for SWE-DAY 2027 <ArrowUpRight className="size-4" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
