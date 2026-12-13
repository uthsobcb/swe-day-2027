/**
 * Builds docs/openapi.json from the route files themselves, so the reference can't drift from the code:
 * every route.ts under app/api/v1 becomes a path, each exported method an operation, the JSDoc above it the
 * description, and a request schema imported into the route (`c.body(x)` / `c.query(x)`) its JSON Schema.
 *
 * It also writes docs/permissions.md (from server/config/permissions.ts) and docs/database.md (from the Mongoose models).
 *
 *   npm run docs:generate       (tests/unit/openapi.test.ts fails when any of the three is stale)
 */
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { PERMISSIONS, ROLE_DEFINITIONS, ROLES } from "../server/config/permissions";

const ROOT = path.resolve(import.meta.dirname, "..");
const API = path.join(ROOT, "app/api/v1");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? routeFiles(p) : f === "route.ts" ? [p] : [];
  });
}

const toPath = (file: string) =>
  "/api/v1/" + path.relative(API, path.dirname(file)).split(path.sep).map((s) => s.replace(/^\[\.\.\.(\w+)\]$/, "{$1}").replace(/^\[(\w+)\]$/, "{$1}")).join("/");

/** The JSDoc right above `export const|async function <METHOD>`, else the file's first JSDoc. */
function describe(src: string, method: string) {
  const m = new RegExp(`/\\*\\*([\\s\\S]*?)\\*/\\s*export (?:const|async function) ${method}\\b`).exec(src) ?? /\/\*\*([\s\S]*?)\*\//.exec(src);
  return m ? m[1].split("\n").map((l) => l.replace(/^\s*\*\s?/, "").trim()).filter(Boolean).join(" ") : "";
}

/** Resolves an identifier imported into the route file to its Zod schema. */
async function importedSchema(src: string, ident: string) {
  const imp = new RegExp(`import \\{[^}]*\\b${ident}\\b[^}]*\\} from "([^"]+)"`).exec(src);
  if (!imp || !imp[1].startsWith("@/")) return null;
  const mod = await import(path.join(ROOT, imp[1].slice(2)) + ".ts");
  return mod[ident] instanceof z.ZodType ? (mod[ident] as z.ZodType) : null;
}
const jsonSchema = (s: z.ZodType, io: "input" | "output") => z.toJSONSchema(s, { io, unrepresentable: "any" });

const PUBLIC = /^\/api\/v1\/(public|health|auth\/(register|forgot-password|reset-password|verify-email|resend-verification|providers|csrf|session|callback|signin|signout|\{))/;

export async function buildSpec() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const file of routeFiles(API).sort()) {
    const src = readFileSync(file, "utf8");
    const p = toPath(file);
    const params = [...p.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    for (const method of METHODS) {
      if (!new RegExp(`export (const|async function) ${method}\\b|export const \\{[^}]*\\b${method}\\b`).test(src)) continue;
      const perms = PERMISSIONS.filter((x) => src.includes(`"${x}"`));
      const doc = [describe(src, method), perms.length ? `Requires ${perms.join(" or ")}.` : ""].filter(Boolean).join(" ");
      const op: Record<string, unknown> = {
        operationId: `${method.toLowerCase()}${p.replace(/\/api\/v1/, "").replace(/[{}]/g, "").replace(/(^|[/-])(\w)/g, (_, __, c: string) => c.toUpperCase())}`,
        tags: [p.split("/")[3]],
        summary: (describe(src, method) || `${method} ${p}`).split(/(?<=\.) /)[0].slice(0, 120),
        description: doc || undefined,
        ...(perms.length ? { "x-permissions": perms } : {}),
        security: PUBLIC.test(p) ? [] : [{ session: [] }],
        parameters: [...params],
        responses: { "200": { $ref: "#/components/responses/Ok" }, default: { $ref: "#/components/responses/Error" } },
      };
      const body = /c\.body\((\w+)\)/.exec(src)?.[1];
      if (body && method !== "GET") {
        const s = await importedSchema(src, body);
        op.requestBody = { required: true, content: { "application/json": { schema: s ? jsonSchema(s, "input") : { type: "object", description: "Validated by a strict schema defined in the route file." } } } };
      }
      const query = /c\.query\((\w+)\)/.exec(src)?.[1];
      if (query) {
        const s = await importedSchema(src, query);
        const props = s ? ((jsonSchema(s, "input") as { properties?: Record<string, unknown>; required?: string[] }) ?? {}) : {};
        for (const [name, schema] of Object.entries(props.properties ?? {})) (op.parameters as unknown[]).push({ name, in: "query", required: props.required?.includes(name) ?? false, schema });
      }
      (paths[p] ??= {})[method.toLowerCase()] = op;
    }
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "SWE-DAY 2027 API",
      version: "1.0.0",
      description:
        "Generated from app/api/v1 by scripts/openapi.ts. Every response is an envelope: { success: true, data, meta: { requestId } } or { success: false, error: { code, message, details }, meta }. " +
        "Mutations need a same-origin Origin header (CSRF). Authorization is per resource: see docs/permissions.md. Errors: 400 BAD_REQUEST, 401 UNAUTHENTICATED, 403 FORBIDDEN/ACCOUNT_INACTIVE, 404 NOT_FOUND (also for records the caller may not see), 409 CONFLICT, 413, 415, 422 VALIDATION_ERROR (details list fields), 429 RATE_LIMITED (Retry-After), 500, 503.",
    },
    servers: [{ url: "/" }],
    components: {
      securitySchemes: { session: { type: "apiKey", in: "cookie", name: "authjs.session-token", description: "Auth.js session cookie (__Secure- prefixed over HTTPS)." } },
      responses: {
        Ok: { description: "Success envelope.", content: { "application/json": { schema: { type: "object", required: ["success", "data", "meta"], properties: { success: { const: true }, data: {}, meta: { type: "object", properties: { requestId: { type: "string" } } } } } } } },
        Error: {
          description: "Error envelope.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["success", "error"],
                properties: {
                  success: { const: false },
                  error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: { type: "array", items: { type: "object", properties: { path: { type: "string" }, message: { type: "string" } } } } } },
                  meta: { type: "object", properties: { requestId: { type: "string" } } },
                },
              },
            },
          },
        },
      },
    },
    paths,
  };
}

/** Role × permission matrix, straight from the role definitions. */
export function permissionsMd() {
  const head = `| Permission | ${ROLES.map((r) => ROLE_DEFINITIONS[r].label).join(" | ")} |\n|---|${ROLES.map(() => ":-:").join("|")}|`;
  const rows = PERMISSIONS.map((p) => `| \`${p}\` | ${ROLES.map((r) => (ROLE_DEFINITIONS[r].permissions.includes(p) ? "✓" : "")).join(" | ")} |`);
  const scopes = ROLES.map((r) => `- **${ROLE_DEFINITIONS[r].label}** (\`${r}\`): ${ROLE_DEFINITIONS[r].scope} scope.`);
  return [
    "# Permission matrix",
    "",
    "Generated from `server/config/permissions.ts` by `npm run docs:generate`. Do not edit by hand.",
    "",
    "Segment-scoped roles act only in the segments of their assignment, checkpoint-scoped roles only at their checkpoints; an empty scope grants nothing. A role assignment may add extra permissions and may expire. Participants act only on their own records (ownership checks in each service), and records a caller may not see answer 404.",
    "",
    head,
    ...rows,
    "",
    "## Scopes",
    "",
    ...scopes,
    "",
  ].join("\n");
}

/** Collections, references and indexes, read from the compiled Mongoose models. */
export async function databaseMd() {
  const models = await import("../server/models");
  const out = ["# Database", "", "Generated from `server/models` by `npm run docs:generate`. Do not edit by hand. Every collection has `createdAt`/`updatedAt` unless noted, and `strict: \"throw\"` rejects unknown fields.", ""];
  for (const [name, m] of Object.entries(models).sort(([a], [b]) => a.localeCompare(b))) {
    const schema = (m as { schema: import("mongoose").Schema }).schema;
    const refs: string[] = [];
    schema.eachPath((p, t) => {
      const ref = (t.options as { ref?: string }).ref ?? (t as unknown as { caster?: { options?: { ref?: string } } }).caster?.options?.ref;
      if (ref) refs.push(`\`${p}\` → ${ref}`);
    });
    out.push(`## ${name}`, "", `References: ${refs.length ? refs.join(", ") : "none"}.`, "", "Indexes:");
    for (const [keys, opts] of schema.indexes()) {
      const o = opts as { unique?: boolean; partialFilterExpression?: unknown; expireAfterSeconds?: number; name?: string };
      const flags = [o.unique && "unique", o.partialFilterExpression && `partial ${JSON.stringify(o.partialFilterExpression)}`, o.expireAfterSeconds != null && `TTL ${o.expireAfterSeconds}s`].filter(Boolean).join(", ");
      out.push(`- \`${JSON.stringify(keys)}\`${flags ? ` (${flags})` : ""}`);
    }
    out.push("");
  }
  return out.join("\n");
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  void Promise.all([buildSpec(), databaseMd()]).then(([spec, db]) => {
    writeFileSync(path.join(ROOT, "docs/openapi.json"), JSON.stringify(spec, null, 2) + "\n");
    writeFileSync(path.join(ROOT, "docs/permissions.md"), permissionsMd());
    writeFileSync(path.join(ROOT, "docs/database.md"), db);
    console.log(`docs/openapi.json: ${Object.keys(spec.paths).length} paths; docs/permissions.md; docs/database.md`);
    process.exit(0);
  });
}
