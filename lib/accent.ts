import type { Accent } from "@/types";

export const accentHex: Record<Accent, string> = {
  blue: "#3C73BE",
  navy: "#14213D",
  ink: "#151515",
  paper: "#FAFAF5",
  yellow: "#FCE45C",
  lime: "#B9F568",
  violet: "#B5A2FF",
  coral: "#FF8D86",
  ice: "#DFEBFF",
};

/** Foreground that keeps contrast on each accent background. */
export const accentFg: Record<Accent, string> = {
  blue: "#FAFAF5",
  navy: "#FAFAF5",
  ink: "#FAFAF5",
  paper: "#151515",
  yellow: "#151515",
  lime: "#151515",
  violet: "#151515",
  coral: "#151515",
  ice: "#151515",
};

export const accentStyle = (a: Accent) => ({ background: accentHex[a], color: accentFg[a] });

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** "28 January 2027" in Asia/Dhaka, regardless of the visitor's timezone. */
export const fmtEventDate = (iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) =>
  new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "Asia/Dhaka" }).format(new Date(iso));
