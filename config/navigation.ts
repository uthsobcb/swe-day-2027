import type { NavItem } from "@/types";

export const nav: NavItem[] = [
  { label: "Home", href: "/#top", id: "top" },
  { label: "About", href: "/#about", id: "about" },
  { label: "Segments", href: "/#segments", id: "segments" },
  { label: "Schedule", href: "/#schedule", id: "schedule" },
  { label: "Guests", href: "/#guests", id: "guests" },
  { label: "Gallery", href: "/#gallery", id: "gallery" },
  { label: "Sponsors", href: "/#sponsors", id: "sponsors" },
];

export const footerLinks = [
  { label: "All segments", href: "/segments" },
  { label: "Full schedule", href: "/schedule" },
  { label: "Guests & speakers", href: "/guests" },
  { label: "Gallery", href: "/gallery" },
  { label: "Sponsors", href: "/sponsors" },
  { label: "Register", href: "/register" },
];
