"use client";

import { useState } from "react";
import { Pencil, Plus, Save, Undo2 } from "lucide-react";
import type { Permission, Role, StaffRole, User } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery, useSession } from "@/hooks/use-service";
import { Async, Avatar, Button, Card, CardHeader, Chip, ConfirmButton, DemoBanner, Field, LoadingBlock, Modal, PageHeader, PermissionDenied, inputCls } from "@/components/ui/app-kit";
import { allPermissions, permissionLabels, roleLabel } from "@/config/roles";
import { cn } from "@/lib/accent";
import { checkpoints } from "@/config/demo";
import { DEMO_MODE } from "@/lib/demo-mode";

const roleForStaffRole = (id: string): Role =>
  id === "role-super" ? "super_admin" : id === "role-admin" ? "admin" : id === "role-judge" ? "judge" : id === "role-checkin" || id === "role-resources" ? "volunteer" : "coordinator";

export function StaffView() {
  const { can, user } = useSession();
  const q = useServiceQuery(() => api.listStaff(), []);
  const segs = useServiceQuery(() => api.getSegments({ includeUnpublished: true }), []);
  const [editing, setEditing] = useState<User | "new" | null>(null);

  if (user && !can("staff.manage") && user.role !== "super_admin")
    return <PermissionDenied>Staff and role management is limited to super administrators (permission “staff.manage”).</PermissionDenied>;

  return (
    <>
      <PageHeader eyebrow="System" title="Staff & roles" description="Who can do what. Changes are audit-logged." actions={<Button size="sm" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Add staff member</Button>} />
      <DemoBanner className="mb-5">Fictional staff accounts. Role permissions here only shape the demo UI. The real backend must enforce every permission.</DemoBanner>
      <Async q={q} skeleton={<LoadingBlock rows={6} />}>
        {({ users, roles }) => (
          <div className="space-y-6">
            <Card>
              <CardHeader title="Staff" description={`${users.length} accounts`} />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <caption className="sr-only">Staff members</caption>
                  <thead><tr className="border-b border-ink/10 text-xs font-bold tracking-wide text-ink/60 uppercase"><th scope="col" className="px-4 py-2.5">Name</th><th scope="col" className="px-4 py-2.5">Role</th><th scope="col" className="px-4 py-2.5">Segment scope</th><th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className="border-b border-ink/5 last:border-0">
                        <td className="px-4 py-2.5"><span className="flex items-center gap-2.5"><Avatar name={u.name} size={30} /><span><span className="block font-semibold">{u.name}</span><span className="text-xs text-ink/55">{u.email}</span></span></span></td>
                        <td className="px-4 py-2.5">{roles.find((r) => r.id === u.staffRoleId)?.name ?? "—"}<span className="block text-xs text-ink/50">{roleLabel[u.role]}</span></td>
                        <td className="px-4 py-2.5"><span className="flex flex-wrap gap-1">{u.segmentScopes.length ? u.segmentScopes.map((s) => <Chip key={s}>{segs.data?.find((x) => x.slug === s)?.short ?? s}</Chip>) : <span className="text-ink/45">All</span>}</span></td>
                        <td className="px-4 py-2.5 text-right"><Button size="xs" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(u)} disabled={u.id === user?.id} title={u.id === user?.id ? "You can't change your own role" : undefined}>Edit</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <PermissionMatrix roles={roles} />
            <StaffModal key={editing === "new" ? "new" : editing?.id ?? "none"} editing={editing} roles={roles} segments={segs.data?.map((s) => ({ slug: s.slug, name: s.name })) ?? []} onClose={() => setEditing(null)} />
          </div>
        )}
      </Async>
    </>
  );
}

function PermissionMatrix({ roles }: { roles: StaffRole[] }) {
  const { run } = useAction();
  const [draft, setDraft] = useState<Record<string, Permission[]>>({});
  const perms = (r: StaffRole) => draft[r.id] ?? r.permissions;
  const dirty = roles.filter((r) => draft[r.id] && [...draft[r.id]].sort().join() !== [...r.permissions].sort().join());
  const toggle = (r: StaffRole, p: Permission) => setDraft((d) => {
    const cur = new Set(d[r.id] ?? r.permissions);
    if (cur.has(p)) cur.delete(p);
    else cur.add(p);
    return { ...d, [r.id]: [...cur] };
  });

  return (
    <Card>
      <CardHeader
        title="Permission matrix"
        description={DEMO_MODE ? "Tick to grant. Save to apply." : "Read only. Role permissions are defined in the server configuration; change what someone can do by changing their role."}
        action={
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" icon={<Undo2 className="size-4" />} disabled={!dirty.length} onClick={() => setDraft({})}>Discard</Button>
            <ConfirmButton
              size="sm"
              icon={<Save className="size-4" />}
              disabled={!dirty.length}
              confirm={{ title: `Save permissions for ${dirty.length} role${dirty.length === 1 ? "" : "s"}?`, description: dirty.map((r) => r.name).join(", ") + ". Staff with these roles gain or lose access immediately.", confirmLabel: "Save permissions", requireReason: true }}
              onConfirm={async () => {
                const ok = await run("perms", async () => {
                  for (const r of dirty) await api.updateRolePermissions(r.id, draft[r.id]);
                  return true;
                }, "Permissions updated");
                if (ok) setDraft({});
                return ok ?? false;
              }}
            >
              Save changes{dirty.length ? ` (${dirty.length})` : ""}
            </ConfirmButton>
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <caption className="sr-only">Permissions granted to each staff role</caption>
          <thead>
            <tr className="border-b border-ink/10">
              <th scope="col" className="sticky left-0 bg-white px-4 py-2.5 text-left text-xs font-bold text-ink/60 uppercase">Role</th>
              {allPermissions.map((p) => <th key={p} scope="col" className="px-2 py-2.5 text-center align-bottom text-[11px] leading-tight font-semibold text-ink/65"><span className="inline-block max-w-20">{permissionLabels[p]}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id} className={cn("border-b border-ink/5 last:border-0", draft[r.id] && dirty.includes(r) && "bg-yellow/15")}>
                <th scope="row" className="sticky left-0 bg-inherit px-4 py-2.5 text-left font-semibold"><span className="block">{r.name}</span><span className="text-xs font-normal text-ink/50">{r.segmentScoped ? "Segment-scoped" : "Event-wide"}</span></th>
                {allPermissions.map((p) => {
                  const locked = !DEMO_MODE || (r.id === "role-super" && p === "staff.manage");
                  return (
                    <td key={p} className="px-2 py-2.5 text-center">
                      <input type="checkbox" className="size-4 accent-blue" checked={perms(r).includes(p)} disabled={locked} title={!DEMO_MODE ? "Defined on the server" : locked ? "Super administrators always keep staff management" : undefined} aria-label={`${r.name}: ${permissionLabels[p]}`} onChange={() => toggle(r, p)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StaffModal({ editing, roles, segments, onClose }: { editing: User | "new" | null; roles: StaffRole[]; segments: { slug: string; name: string }[]; onClose: () => void }) {
  const { run, pending } = useAction();
  const existing = editing && editing !== "new" ? editing : null;
  const [name, setName] = useState(existing?.name ?? "");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [roleId, setRoleId] = useState(existing?.staffRoleId ?? "role-checkin");
  const [scopes, setScopes] = useState<string[]>(existing?.segmentScopes ?? []);
  const [points, setPoints] = useState<string[]>(existing?.checkpointScopes ?? []);
  const role = roles.find((r) => r.id === roleId);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const canSave = existing ? true : name.trim().length > 1 && validEmail;

  const save = async () => {
    const ok = existing
      ? await run("save", () => api.assignStaff(existing.id, roleId, role?.segmentScoped ? scopes : [], role?.checkpointScoped ? points : []).then(() => true), "Staff role updated")
      : await run("save", () => api.addStaff({ name: name.trim(), email: email.trim(), role: roleForStaffRole(roleId), roleId, segmentScopes: role?.segmentScoped ? scopes : [], checkpointScopes: role?.checkpointScoped ? points : [] }).then(() => true), DEMO_MODE ? "Staff member added (demo, no invite sent)" : "Invitation sent");
    if (ok) onClose();
  };

  return (
    <Modal
      open={!!editing}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : "Add staff member"}
      description={existing ? "Change role and scope. This replaces the person's current roles." : DEMO_MODE ? "Creates a demo staff account. No invitation email is sent." : "New accounts get a one-time activation email. An existing account just gains the role."}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={pending === "save"} disabled={!canSave}>{existing ? "Save" : "Add staff"}</Button></>}
    >
      <div className="space-y-4">
        {!existing && (
          <>
            <Field label="Full name" htmlFor="st-name" required><input id="st-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Email" htmlFor="st-email" required error={email && !validEmail ? "Enter a valid email." : null} hint={DEMO_MODE ? "Use a fictional address, e.g. name@demo.swe-day.test" : undefined}><input id="st-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!email && !validEmail} /></Field>
          </>
        )}
        <Field label="Role" htmlFor="st-role" hint={role?.description}>
          <select id="st-role" className={inputCls} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
        {role?.checkpointScoped && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Checkpoints</legend>
            <div className="flex flex-wrap gap-2">
              {checkpoints.map((c) => {
                const on = points.includes(c.id);
                return (
                  <label key={c.id} className={cn("cursor-pointer rounded-full border px-3 py-1.5 text-sm", on ? "border-ink bg-lime" : "border-ink/20 bg-white")}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setPoints(on ? points.filter((x) => x !== c.id) : [...points, c.id])} />
                    {c.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {role?.segmentScoped && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Segment scope</legend>
            <div className="flex flex-wrap gap-2">
              {segments.map((s) => {
                const on = scopes.includes(s.slug);
                return (
                  <label key={s.slug} className={cn("cursor-pointer rounded-full border px-3 py-1.5 text-sm", on ? "border-ink bg-lime" : "border-ink/20 bg-white")}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setScopes(on ? scopes.filter((x) => x !== s.slug) : [...scopes, s.slug])} />
                    {s.name}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
