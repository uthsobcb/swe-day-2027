import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Megaphone } from "lucide-react";
import { cn } from "@/lib/accent";

export function Logo({ className, priority }: { className?: string; priority?: boolean }) {
  return (
    <Image
      src="/branding/swe-logo.png"
      alt="Department of Software Engineering, DIU"
      width={800}
      height={439}
      priority={priority}
      className={cn("h-auto", className)}
    />
  );
}

type BtnProps = {
  href: string;
  children: React.ReactNode;
  variant?: "yellow" | "ink" | "outline" | "paper" | "blue";
  size?: "md" | "lg" | "xl";
  className?: string;
  arrow?: boolean;
};

const variants = {
  yellow: "bg-yellow text-ink border-ink shadow-hard-sm hover:shadow-hard",
  ink: "bg-ink text-paper border-ink hover:bg-blue",
  blue: "bg-blue text-paper border-ink shadow-hard-sm hover:shadow-hard",
  paper: "bg-paper text-ink border-ink shadow-hard-sm hover:shadow-hard",
  outline: "bg-transparent text-current border-current hover:bg-current/10",
};
const sizes = { md: "h-11 px-5 text-sm", lg: "h-14 px-7 text-base", xl: "h-16 md:h-20 px-8 md:px-12 text-lg md:text-2xl" };

/** Capsule CTA (logo-shaped). Hover nudges + animated arrow; active presses into its shadow. */
export function CapsuleLink({ href, children, variant = "yellow", size = "lg", className, arrow = true }: BtnProps) {
  return (
    <Link
      href={href}
      className={cn(
        "group/btn inline-flex items-center justify-center gap-3 rounded-full border-[2.5px] font-display font-bold tracking-tight",
        "transition-[transform,box-shadow,background-color] duration-200 hover:-translate-x-0.5 hover:-translate-y-0.5",
        "active:translate-x-[3px] active:translate-y-[3px] active:shadow-none",
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {children}
      {arrow && (
        <span className="relative grid size-[1.4em] place-items-center overflow-hidden rounded-full bg-ink text-paper">
          <ArrowUpRight className="size-[0.9em] transition-transform duration-300 group-hover/btn:-translate-y-[150%] group-hover/btn:translate-x-[150%]" />
          <ArrowUpRight className="absolute size-[0.9em] -translate-x-[150%] translate-y-[150%] transition-transform duration-300 group-hover/btn:translate-x-0 group-hover/btn:translate-y-0" />
        </span>
      )}
    </Link>
  );
}

/** Mono section marker, e.g. "03 / Segments" */
export function Marker({ n, children, className }: { n: string; children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("mono-label flex items-center gap-3", className)}>
      <span className="rounded-full border-2 border-current px-2 py-0.5">{n}</span>
      <span className="h-px w-10 bg-current" />
      {children}
    </p>
  );
}

/** Honest placeholder for unconfirmed info. */
export function Announce({ children = "Announcement coming soon", className }: { children?: React.ReactNode; className?: string }) {
  return (
    <span className={cn("mono-label inline-flex items-center gap-2 rounded-full border-2 border-dashed border-current px-3 py-1.5", className)}>
      <Megaphone className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}

export function Sticker({ children, className, color = "bg-yellow" }: { children: React.ReactNode; className?: string; color?: string }) {
  return (
    <span className={cn("mono-label inline-block rounded-full border-2 border-ink px-3 py-1.5 text-ink shadow-hard-sm", color, className)}>
      {children}
    </span>
  );
}
