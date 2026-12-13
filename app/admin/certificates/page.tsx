"use client";

import { useMemo, useState } from "react";
import { Award, Ban, CheckCircle2, Eye, Send, Sparkles } from "lucide-react";
import type { Certificate } from "@/types/platform";
import { api } from "@/services";
import { useAction, useServiceQuery } from "@/hooks/use-service";
import { Async, Button, ConfirmButton, DemoBanner, Field, Modal, Notice, PageHeader, Stat, StatusPill, inputCls } from "@/components/ui/app-kit";
import { DataTable, col } from "@/components/tables/DataTable";
import { Logo } from "@/components/ui/primitives";
import { Gate } from "@/features/admin-competition/shared";
import { fmtDate } from "@/lib/platform-utils";
import { DEMO_MODE } from "@/lib/demo-mode";

type Row = Certificate & { name: string };
const h = col<Row>();
const cats: Certificate["category"][] = ["participation", "competition", "achievement", "winner", "special"];

export default function CertificatesPage() {
  return <Gate perm="results.publish"><Certificates /></Gate>;
}

function Certificates() {
  const q = useServiceQuery(() => Promise.all([api.listCertificatesAdmin(), api.getSegments({ includeUnpublished: true })]), []);
  const [preview, setPreview] = useState<Row | null>(null);
  const [gen, setGen] = useState(false);
  const { run } = useAction();
  const columns = useMemo(() => [
    h.accessor("ref", { header: "Ref", cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    h.accessor("name", { header: "Participant", cell: (i) => <span className="font-semibold">{i.getValue()}</span> }),
    h.accessor("title", { header: "Certificate" }),
    h.accessor("category", { header: "Category", filterFn: "equalsString", cell: (i) => <span className="capitalize">{i.getValue()}</span> }),
    h.accessor("status", { header: "Status", filterFn: "equalsString", cell: (i) => <StatusPill status={i.getValue()} /> }),
    h.accessor((r) => r.issuedAt ?? "", { id: "issuedAt", header: "Issued", cell: (i) => (i.getValue() ? fmtDate(i.getValue()) : "—") }),
    h.display({ id: "preview", header: "", cell: (i) => <Button size="xs" variant="ghost" icon={<Eye className="size-3.5" />} onClick={(e) => { e.stopPropagation(); setPreview(i.row.original); }}>Preview</Button> }),
  ], []);

  const bulk = (rows: Row[], clear: () => void) => {
    const ids = rows.map((r) => r.id);
    const notApproved = rows.filter((r) => r.status !== "approved").length;
    return (
      <>
        <ConfirmButton size="xs" variant="success" icon={<CheckCircle2 className="size-3.5" />} confirm={{ title: `Approve ${rows.length} certificate(s)?`, requireReason: true, confirmLabel: "Approve" }} onConfirm={async (reason) => { if (await run("ap", async () => { await api.setCertificateStatus(ids, "approved", reason); return true; }, "Approved")) clear(); }}>Approve</ConfirmButton>
        <ConfirmButton size="xs" icon={<Send className="size-3.5" />} disabled={notApproved > 0} title={notApproved ? "Only approved certificates can be issued" : undefined}
          confirm={{ title: `Issue ${rows.length} certificate(s)?`, description: DEMO_MODE ? "Participants are notified and can view them in the portal. In this demo no real certificate is produced — each carries a SAMPLE watermark." : "Participants are notified by email and in the portal, and can download a PDF with a verification link. Revoking later makes verification fail.", requireReason: true, confirmLabel: "Issue" }}
          onConfirm={async (reason) => { if (await run("is", async () => { await api.setCertificateStatus(ids, "issued", reason); return true; }, DEMO_MODE ? "Issued (demo)" : "Issued")) clear(); }}>Issue</ConfirmButton>
        <ConfirmButton size="xs" variant="danger" icon={<Ban className="size-3.5" />} confirm={{ title: `Revoke ${rows.length} certificate(s)?`, tone: "danger", requireReason: true, confirmLabel: "Revoke" }} onConfirm={async (reason) => { if (await run("rv", async () => { await api.setCertificateStatus(ids, "revoked", reason); return true; }, "Revoked")) clear(); }}>Revoke</ConfirmButton>
      </>
    );
  };

  return (
    <>
      <PageHeader eyebrow="Event" title="Certificates" description="Generate eligibility lists, approve, then issue. Winner certificates require published results." actions={<Button icon={<Sparkles className="size-4" />} onClick={() => setGen(true)}>Generate eligible</Button>} />
      <DemoBanner className="mb-5">Issuing in this demo does not produce a real certificate. Certificates are not issued before backend authorization exists.</DemoBanner>
      <Async q={q}>
        {([certs, segs]) => (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(["eligible", "approved", "issued", "revoked"] as const).map((s) => <Stat key={s} label={s[0].toUpperCase() + s.slice(1)} value={certs.filter((c) => c.status === s).length} />)}
            </div>
            <DataTable
              label="Certificates"
              data={certs}
              columns={columns}
              getRowId={(r) => r.id}
              exportName="certificates"
              bulkActions={bulk}
              searchPlaceholder="Search name, ref…"
              filters={[
                { columnId: "category", label: "Category", options: cats.map((c) => ({ value: c, label: c })) },
                { columnId: "status", label: "Status", options: ["eligible", "approved", "issued", "revoked"].map((s) => ({ value: s, label: s })) },
              ]}
            />
            {gen && <Generate segs={segs.map((s) => ({ slug: s.slug, name: s.name }))} onClose={() => setGen(false)} />}
          </>
        )}
      </Async>
      <Modal open={!!preview} onClose={() => setPreview(null)} size="xl" title="Certificate preview" description={preview ? `${preview.ref} · ${preview.status}` : undefined}>
        {preview && (
          <div className="relative overflow-hidden rounded-2xl border-4 border-double border-ink bg-white p-10 text-center">
            <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center"><p className="font-display rotate-[-22deg] text-[7rem] font-bold text-coral/25">SAMPLE</p></div>
            <Logo className="mx-auto w-24" />
            <p className="mono-label mt-6 text-blue">SWE-DAY 2027 · Department of Software Engineering, DIU</p>
            <p className="font-display mt-4 text-4xl font-bold">{preview.title}</p>
            <p className="mt-6 text-sm text-ink/60">This is to certify that</p>
            <p className="font-display mt-2 text-3xl font-bold underline decoration-yellow decoration-4 underline-offset-8">{preview.name}</p>
            <p className="mx-auto mt-6 max-w-md text-sm text-ink/65">took part in SWE-DAY 2027{preview.segmentSlug ? ` — ${preview.segmentSlug.replace(/-/g, " ")}` : ""}.</p>
            <div className="mt-10 flex justify-between text-xs text-ink/50"><span>Ref {preview.ref}</span><span>Signatures pending</span></div>
            <p className="mt-4 text-xs font-bold text-[#b3261e]">SAMPLE · NOT AN OFFICIAL CERTIFICATE</p>
          </div>
        )}
      </Modal>
    </>
  );
}

function Generate({ segs, onClose }: { segs: { slug: string; name: string }[]; onClose: () => void }) {
  const [cat, setCat] = useState<Certificate["category"]>("participation");
  const [slug, setSlug] = useState("");
  const { run, pending } = useAction();
  const needsSeg = cat === "achievement" || cat === "winner" || cat === "special";
  return (
    <Modal open onClose={onClose} title="Generate eligible certificates" description="Creates “eligible” records only. Nothing is issued until approved and issued."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={<Award className="size-4" />} disabled={needsSeg && !slug} loading={pending === "gen"} onClick={async () => { const n = await run("gen", () => api.generateEligibleCertificates(cat, slug || undefined), (n) => (n ? `${n} new eligible certificate(s)` : "No new eligible participants")); if (n !== undefined) onClose(); }}>Generate</Button></>}>
      <div className="space-y-4">
        <Field label="Category" htmlFor="g-c">
          <select id="g-c" className={inputCls} value={cat} onChange={(e) => setCat(e.target.value as Certificate["category"])}>{cats.map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}</select>
        </Field>
        <Field label="Segment" htmlFor="g-s" hint={needsSeg ? "Required. Uses published awards." : "Optional"} required={needsSeg}>
          <select id="g-s" className={inputCls} value={slug} onChange={(e) => setSlug(e.target.value)}><option value="">{needsSeg ? "Choose…" : "All segments"}</option>{segs.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select>
        </Field>
        <Notice tone="info">{cat === "participation" ? "Eligible: participants checked in at the main entry." : cat === "competition" ? "Eligible: approved/completed segment registrations." : "Eligible: members of submissions with an award in published results."}</Notice>
      </div>
    </Modal>
  );
}
