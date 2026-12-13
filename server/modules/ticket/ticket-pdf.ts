import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage,
  pushGraphicsState, popGraphicsState, moveTo, lineTo, appendBezierCurve, closePath, clip, endPath,
} from "pdf-lib";
import QRCode from "qrcode";
import { EventSettings, Participant, Registration, Segment, SegmentRegistration, Ticket, User } from "@/server/models";
import { qrPayloadOf } from "./ticket.service";
import { conflict, notFound } from "@/server/utils/errors";
import { event } from "@/config/event";
import { logger } from "@/server/utils/logger";

const CATEGORY: Record<string, string> = { student: "Student", faculty: "Faculty", alumni: "Alumni", guest: "Guest", externalParticipant: "External participant" };
// The on-screen ticket's palette (app/globals.css).
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const INK = hex("#151515"), PAPER = hex("#fafaf5"), BLUE = hex("#3c73be"), YELLOW = hex("#fce45c"), LIME = hex("#b9f568"), ICE = hex("#dfebff"), WHITE = rgb(1, 1, 1);

/**
 * ponytail: the standard Helvetica font only encodes Latin-1. Other characters (e.g. Bangla names)
 * are dropped from the PDF; the HTML ticket renders them fully. Embed a Unicode font with @pdf-lib/fontkit if needed.
 */
const latin = (font: PDFFont, s: string) => [...s].filter((ch) => { try { font.encodeText(ch); return true; } catch { return false; } }).join("").trim();
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

let logoBytes: Promise<Buffer> | null = null;
const logo = () => (logoBytes ??= readFile(path.join(process.cwd(), "public/branding/swe-logo.png")));

/** The Google profile picture, if any; best effort (2 s), the ticket falls back to initials. */
async function photoBytes(url: string | null | undefined) {
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^image\/(jpeg|png)/.test(type)) return null;
    return { bytes: new Uint8Array(await r.arrayBuffer()), png: type.includes("png") };
  } catch (e) {
    logger.warn("ticket photo unavailable", { error: { message: (e as Error).message } });
    return null;
  }
}

/** Generated on demand, never stored. Only the owner of an active ticket can download it. */
export async function ticketPdf(participantId: string) {
  const t = await Ticket.findOne({ participantId }).sort({ createdAt: -1 }).lean();
  if (!t) throw notFound("Ticket");
  if (t.status !== "active") throw conflict("This ticket is not active, so it cannot be downloaded.");
  const [p, reg, ev, srs] = await Promise.all([
    Participant.findById(t.participantId).select("userId fullName participantCategory participantReference department batch").lean(),
    Registration.findById(t.registrationId).select("registrationReference").lean(),
    EventSettings.findById(t.eventId).select("eventName eventDate timezone").lean(),
    SegmentRegistration.find({ participantId: t.participantId, status: { $in: ["pending", "approved"] } }).select("segmentId").lean(),
  ]);
  if (!p || !reg || !ev) throw notFound("Ticket");
  const [user, segs] = await Promise.all([
    User.findById(p.userId).select("imageUrl").lean(),
    Segment.find({ _id: { $in: srs.map((s) => s.segmentId) } }).select("name shortName").sort({ name: 1 }).lean(),
  ]);

  const doc = await PDFDocument.create();
  doc.setTitle(`${ev.eventName} ticket ${t.ticketReference}`);
  doc.setCreator(ev.eventName);
  const [regular, bold, mono, monoBold] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica), doc.embedFont(StandardFonts.HelveticaBold), doc.embedFont(StandardFonts.Courier), doc.embedFont(StandardFonts.CourierBold),
  ]);
  const logoImg = await doc.embedPng(await logo());
  const photo = await photoBytes(user?.imageUrl);
  const photoImg = photo ? await (photo.png ? doc.embedPng(photo.bytes) : doc.embedJpg(photo.bytes)).catch(() => null) : null;

  // Chips wrap, so the card's height depends on how many segments there are.
  const chips = segs.map((s) => latin(bold, s.shortName || s.name)).filter(Boolean);
  const CW = 420, X = 30, TOP = 30, PAD = 24;
  const chipRows: string[][] = [];
  let row: string[] = [], rowW = 0;
  for (const c of chips) {
    const w = bold.widthOfTextAtSize(c, 9) + 20;
    if (row.length && rowW + w > CW - PAD * 2) { chipRows.push(row); row = []; rowW = 0; }
    row.push(c); rowW += w + 6;
  }
  if (row.length) chipRows.push(row);

  // Layout, top-down inside the card.
  const HEADER = 214, BAND = 36, PERSON = 104, CHIPS = chipRows.length ? chipRows.length * 26 + 4 : 0;
  const perfY = HEADER + BAND + PERSON + CHIPS + 18;
  const qrTop = perfY + 22, FOOT = 40;
  const CH = qrTop + 132 + 24 + FOOT;
  const W = CW + X * 2, H = CH + TOP * 2 + 6;
  const page = doc.addPage([W, H]);
  const at = (top: number) => H - TOP - top; // card-relative top → PDF y

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: ICE });
  // Hard shadow, card, then the coloured sections clipped to the card's rounded corners.
  rounded(page, X + 6, at(CH) - 6, CW, CH, 28, { color: INK });
  rounded(page, X, at(CH), CW, CH, 28, { color: WHITE });
  withClip(page, X, at(CH), CW, CH, 28, () => {
    page.drawRectangle({ x: X, y: at(HEADER), width: CW, height: HEADER, color: BLUE });
    page.drawRectangle({ x: X, y: at(HEADER + BAND), width: CW, height: BAND, color: LIME });
    page.drawRectangle({ x: X, y: at(CH), width: CW, height: FOOT, color: PAPER });
    page.drawLine({ start: { x: X, y: at(CH - FOOT) }, end: { x: X + CW, y: at(CH - FOOT) }, thickness: 0.75, color: INK, opacity: 0.1 });
  });
  rounded(page, X, at(CH), CW, CH, 28, { borderColor: INK, borderWidth: 2 });

  // Header: logo plate, e-ticket pill, title, organizer, date and venue.
  const L = X + PAD;
  rounded(page, L, at(20 + 44), 86, 44, 12, { color: PAPER });
  const lw = 70, lh = (lw * logoImg.height) / logoImg.width;
  page.drawImage(logoImg, { x: L + 8, y: at(20 + 22) - lh / 2, width: lw, height: lh });
  const pill = "E-TICKET";
  const pw = mono.widthOfTextAtSize(pill, 8) + 22;
  rounded(page, X + CW - PAD - pw, at(28 + 20), pw, 20, 10, { borderColor: WHITE, borderWidth: 1, borderOpacity: 0.45 });
  page.drawText(pill, { x: X + CW - PAD - pw + 11, y: at(28 + 20) + 7, size: 8, font: mono, color: WHITE });
  const name = latin(bold, ev.eventName.replace(/\s*2027\s*$/, "").toUpperCase()) || "SWE-DAY";
  page.drawText(name, { x: L, y: at(112), size: 34, font: bold, color: WHITE });
  page.drawText(" 2027", { x: L + bold.widthOfTextAtSize(name, 34), y: at(112), size: 34, font: bold, color: YELLOW });
  page.drawText(latin(regular, `${event.organizer.department} · DIU`), { x: L, y: at(134), size: 11, font: regular, color: WHITE, opacity: 0.82 });
  const date = ev.eventDate ? new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: ev.timezone || "Asia/Dhaka" }).format(ev.eventDate) : "TBA";
  const half = (CW - PAD * 2) / 2;
  for (const [i, [k, v]] of ([["DATE", date], ["VENUE", event.venue?.name ?? "DIU campus (TBA)"]] as const).entries()) {
    page.drawText(k, { x: L + i * half, y: at(166), size: 7.5, font: bold, color: WHITE, opacity: 0.6 });
    page.drawText(latin(bold, v), { x: L + i * half, y: at(184), size: 12, font: bold, color: WHITE });
  }

  // Status band.
  const by = at(HEADER + BAND / 2);
  page.drawCircle({ x: L + 6, y: by, size: 6, borderColor: INK, borderWidth: 1.4 });
  page.drawSvgPath("M -2.6 0 L -0.6 2 L 2.8 -1.8", { x: L + 6, y: by, borderColor: INK, borderWidth: 1.4 });
  page.drawText("Confirmed", { x: L + 18, y: by - 4, size: 12, font: bold, color: INK });

  // Person: avatar (Google photo or initials), name, category · batch, department.
  const ay = HEADER + BAND + 20, R = 32, cx = L + R, cy = at(ay + R);
  if (photoImg) {
    withClip(page, cx - R, cy - R, R * 2, R * 2, R, () => page.drawImage(photoImg, { x: cx - R, y: cy - R, width: R * 2, height: R * 2 }));
  } else {
    page.drawCircle({ x: cx, y: cy, size: R, color: ICE });
    const ini = latin(bold, initials(p.fullName)) || "?";
    page.drawText(ini, { x: cx - bold.widthOfTextAtSize(ini, 22) / 2, y: cy - 8, size: 22, font: bold, color: INK });
  }
  page.drawCircle({ x: cx, y: cy, size: R, borderColor: INK, borderWidth: 0.75, borderOpacity: 0.15 });
  const tx = L + R * 2 + 16;
  page.drawText(fit(bold, p.fullName.toUpperCase(), 18, X + CW - PAD - tx), { x: tx, y: cy + 6, size: 18, font: bold, color: INK });
  page.drawText(latin(regular, [CATEGORY[p.participantCategory] ?? p.participantCategory, p.batch].filter(Boolean).join(" · ")), { x: tx, y: cy - 12, size: 12, font: regular, color: INK, opacity: 0.65 });
  if (p.department) page.drawText(fit(regular, p.department, 10, X + CW - PAD - tx), { x: tx, y: cy - 26, size: 10, font: regular, color: INK, opacity: 0.55 });

  chipRows.forEach((cs, i) => {
    let x = L;
    const top = HEADER + BAND + PERSON + i * 26;
    for (const c of cs) {
      const w = bold.widthOfTextAtSize(c, 9) + 20;
      rounded(page, x, at(top + 20), w, 20, 10, { color: PAPER, borderColor: INK, borderWidth: 0.75, borderOpacity: 0.15 });
      page.drawText(c, { x: x + 10, y: at(top + 20) + 6.5, size: 9, font: bold, color: INK });
      x += w + 6;
    }
  });

  // Perforation: dashed line with half-circle notches cut into the card edges.
  page.drawLine({ start: { x: X + 20, y: at(perfY) }, end: { x: X + CW - 20, y: at(perfY) }, thickness: 1.5, color: INK, opacity: 0.25, dashArray: [5, 4] });
  withClip(page, X, at(CH), CW, CH, 28, () => {
    for (const nx of [X, X + CW]) page.drawCircle({ x: nx, y: at(perfY), size: 11, color: PAPER, borderColor: INK, borderWidth: 2 });
  });
  rounded(page, X, at(CH), CW, CH, 28, { borderColor: INK, borderWidth: 2 }); // over the notches, like overflow-hidden

  // QR as vector modules: crisp at any print resolution.
  rounded(page, L, at(qrTop + 132), 132, 132, 16, { color: WHITE, borderColor: INK, borderWidth: 0.75, borderOpacity: 0.15 });
  const qr = QRCode.create(qrPayloadOf(t), { errorCorrectionLevel: "M" });
  const n = qr.modules.size, cell = 116 / n, ox = L + 8, oy = at(qrTop + 8);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.modules.get(r, c)) page.drawRectangle({ x: ox + c * cell, y: oy - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });

  const issued = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: ev.timezone || "Asia/Dhaka" }).format(t.issuedAt);
  const dl: [string, string, PDFFont][] = [["PASS NO.", t.ticketReference, monoBold], ["REGISTRATION", p.participantReference, mono], ["ISSUED", `${issued} · v${t.credentialVersion}`, regular]];
  dl.forEach(([k, v, f], i) => {
    const top = qrTop + 22 + i * 40;
    page.drawText(k, { x: L + 132 + 20, y: at(top), size: 7.5, font: bold, color: INK, opacity: 0.5 });
    page.drawText(latin(f, v), { x: L + 132 + 20, y: at(top + 16), size: 12, font: f, color: INK });
  });

  page.drawText("Show this QR code at the entry checkpoint. It is personal: do not share it.", { x: L, y: at(CH - FOOT / 2 + 3.5), size: 9.5, font: regular, color: INK, opacity: 0.65 });
  return { bytes: await doc.save(), filename: `${t.ticketReference}.pdf` };
}

/** Shrinks to the space available, then truncates with an ellipsis. */
function fit(font: PDFFont, s: string, size: number, max: number) {
  let out = latin(font, s);
  while (out.length > 1 && font.widthOfTextAtSize(out, size) > max) out = out.slice(0, -2) + "…";
  return out.replace(/…+/, "…");
}

/** SVG path for a rounded rectangle whose top-left is the origin (SVG y points down). */
const roundedPath = (w: number, h: number, r: number) =>
  `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;

/** x, y: bottom-left in PDF coordinates, like drawRectangle. */
function rounded(page: PDFPage, x: number, y: number, w: number, h: number, r: number, o: Parameters<PDFPage["drawSvgPath"]>[1]) {
  page.drawSvgPath(roundedPath(w, h, r), { x, y: y + h, ...o });
}

/** Runs draw() clipped to a rounded rectangle (a circle when r = w/2 = h/2). */
function withClip(page: PDFPage, x: number, y: number, w: number, h: number, r: number, draw: () => void) {
  const k = 0.5523 * r; // cubic Bézier approximation of a quarter circle
  page.pushOperators(
    pushGraphicsState(),
    moveTo(x + r, y),
    ...[[x + w - r, y, x + w - r + k, y, x + w, y + r - k, x + w, y + r], [x + w, y + h - r, x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h],
      [x + r, y + h, x + r - k, y + h, x, y + h - r + k, x, y + h - r], [x, y + r, x, y + r - k, x + r - k, y, x + r, y]]
      .flatMap(([lx, ly, ...c]) => [lineTo(lx!, ly!), appendBezierCurve(c[0]!, c[1]!, c[2]!, c[3]!, c[4]!, c[5]!)]),
    closePath(),
    clip(),
    endPath(),
  );
  draw();
  page.pushOperators(popGraphicsState());
}
