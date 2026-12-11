/**
 * Build-time switch between the in-browser demo (fictional data, role switcher) and the real
 * backend. Production builds must leave it off; the server refuses to start in production with it on.
 */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
