/** Client IP as reported by the platform proxy (Cloudflare sets cf-connecting-ip; Vercel/nginx/Traefik set x-forwarded-for / x-real-ip). */
export function clientIp(req: Request): string {
  // ponytail: trusts Cloudflare's header; anyone reaching the origin directly can spoof it. Lock the origin to Cloudflare IPs if that matters.
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
