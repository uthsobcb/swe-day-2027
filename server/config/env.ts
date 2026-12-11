import "server-only";
import { z } from "zod";

const flag = z.enum(["true", "false"]).default("false").transform((v) => v === "true");
const key32 = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 random bytes, base64 encoded (openssl rand -base64 32)");

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_URL: z.url(),
    MONGODB_URI: z.string().startsWith("mongodb"),
    MONGODB_DB_NAME: z.string().optional(),

    // Separate secrets per purpose. Never reuse one value for several of these.
    AUTH_SECRET: z.string().min(32),
    TICKET_ENCRYPTION_KEY: key32,
    CRON_SECRET: z.string().min(32),

    AUTH_GOOGLE_ID: z.string().optional(),
    AUTH_GOOGLE_SECRET: z.string().optional(),

    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),

    STORAGE_PROVIDER: z.enum(["s3"]).optional(),
    STORAGE_ENDPOINT: z.string().optional(),
    STORAGE_REGION: z.string().optional(),
    STORAGE_BUCKET: z.string().optional(),
    STORAGE_ACCESS_KEY: z.string().optional(),
    STORAGE_SECRET_KEY: z.string().optional(),

    PAYMENT_PROVIDER: z.string().optional(),
    PAYMENT_MERCHANT_ID: z.string().optional(),
    PAYMENT_SECRET: z.string().optional(),
    PAYMENT_WEBHOOK_SECRET: z.string().optional(),

    ENABLE_FILE_UPLOADS: flag,
    ENABLE_PAYMENTS: flag,
    ENABLE_CERTIFICATES: flag,
    ENABLE_DEMO_MODE: flag,
    /** Client build flag; read here only so production refuses to start with the demo UI. */
    NEXT_PUBLIC_DEMO_MODE: flag,
  })
  .superRefine((e, ctx) => {
    const need = (on: boolean, feature: string, keys: (keyof typeof e)[]) => {
      if (!on) return;
      for (const k of keys) if (!e[k]) ctx.addIssue({ code: "custom", path: [k], message: `required when ${feature} is enabled` });
    };
    need(e.ENABLE_FILE_UPLOADS, "ENABLE_FILE_UPLOADS", ["STORAGE_PROVIDER", "STORAGE_BUCKET", "STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY"]);
    need(e.ENABLE_PAYMENTS && !!e.PAYMENT_PROVIDER && e.PAYMENT_PROVIDER !== "manual", "an online PAYMENT_PROVIDER", ["PAYMENT_MERCHANT_ID", "PAYMENT_SECRET", "PAYMENT_WEBHOOK_SECRET"]);
    need(!!e.AUTH_GOOGLE_ID, "Google sign-in", ["AUTH_GOOGLE_SECRET"]);
    need(!!e.RESEND_API_KEY, "Resend", ["EMAIL_FROM"]);
    if (e.NODE_ENV === "production" && e.ENABLE_DEMO_MODE) ctx.addIssue({ code: "custom", path: ["ENABLE_DEMO_MODE"], message: "demo mode cannot run in production" });
    if (e.NODE_ENV === "production" && e.NEXT_PUBLIC_DEMO_MODE) ctx.addIssue({ code: "custom", path: ["NEXT_PUBLIC_DEMO_MODE"], message: "the demo UI cannot ship in production" });
    const secrets = [e.AUTH_SECRET, e.TICKET_ENCRYPTION_KEY, e.CRON_SECRET, e.PAYMENT_WEBHOOK_SECRET].filter(Boolean);
    if (new Set(secrets).size !== secrets.length) ctx.addIssue({ code: "custom", path: ["AUTH_SECRET"], message: "each secret must be a different value" });
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated on first use, so `next build` works without secrets; any server request fails loudly if config is wrong. */
export function env(): Env {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid server environment:\n${lines}`);
  }
  return (cached = r.data);
}
