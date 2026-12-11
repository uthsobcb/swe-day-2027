import { z } from "zod";

export const MAX_PAGE_SIZE = 100;

/** Parses ?page&pageSize&sort against an explicit allowlist of sortable fields. */
export function pagination<F extends string>(params: URLSearchParams, sortable: readonly [F, ...F[]], defaultSort: `${"" | "-"}${F}`) {
  const q = z
    .object({
      page: z.coerce.number().int().min(1).max(10_000).default(1),
      pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
      sort: z.string().regex(new RegExp(`^-?(${sortable.join("|")})$`)).default(defaultSort),
    })
    .parse({ page: params.get("page") ?? undefined, pageSize: params.get("pageSize") ?? undefined, sort: params.get("sort") ?? undefined });
  const desc = q.sort.startsWith("-");
  const field = desc ? q.sort.slice(1) : q.sort;
  return {
    page: q.page,
    pageSize: q.pageSize,
    skip: (q.page - 1) * q.pageSize,
    sort: { [field]: desc ? -1 : 1, _id: desc ? -1 : 1 } as Record<string, 1 | -1>,
    meta: (total: number) => ({ page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) }),
  };
}

/** Escapes user text for use inside a RegExp (search boxes). */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
