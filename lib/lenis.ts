import type Lenis from "lenis";

export const lenisRef: { current: Lenis | null } = { current: null };

/** Smooth-scroll to an element id, falling back to native scrolling. */
export function scrollToId(id: string) {
  const el = id === "top" ? document.body : document.getElementById(id);
  if (!el) return false;
  if (lenisRef.current) lenisRef.current.scrollTo(id === "top" ? 0 : el, { offset: -80 });
  else el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return true;
}
