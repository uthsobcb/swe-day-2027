/** Client IP as reported by the platform proxy (Vercel/nginx set x-forwarded-for / x-real-ip). */
export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
