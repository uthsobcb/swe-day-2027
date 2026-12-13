import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildSpec, databaseMd, permissionsMd } from "@/scripts/openapi";

it("docs/openapi.json matches the routes (run npm run docs:generate after changing an API)", async () => {
  const committed = JSON.parse(readFileSync("docs/openapi.json", "utf8"));
  const spec = JSON.parse(JSON.stringify(await buildSpec()));
  expect(Object.keys(spec.paths)).toEqual(Object.keys(committed.paths));
  expect(spec).toEqual(committed);
  for (const [p, ops] of Object.entries(spec.paths as Record<string, Record<string, { description?: string }>>))
    for (const [m, op] of Object.entries(ops)) expect(op.description, `${m.toUpperCase()} ${p} needs a doc comment`).toBeTruthy();
});

it("docs/permissions.md and docs/database.md are current (npm run docs:generate)", async () => {
  expect(readFileSync("docs/permissions.md", "utf8")).toBe(permissionsMd());
  expect(readFileSync("docs/database.md", "utf8")).toBe(await databaseMd());
});
