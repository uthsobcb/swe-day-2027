import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { EventSettings, Participant, Registration, Ticket } from "@/server/models";
import { qrPayloadOf } from "./ticket.service";
import { conflict, notFound } from "@/server/utils/errors";
import { event } from "@/config/event";

const CATEGORY: Record<string, string> = { student: "Student", faculty: "Faculty", alumni: "Alumni", guest: "Guest", externalParticipant: "External participant" };
const INK = rgb(0.08, 0.08, 0.1);
const BLUE = rgb(0.16, 0.27, 0.95);
const MUTED = rgb(0.42, 0.42, 0.46);

/**
 * ponytail: the standard Helvetica font only encodes Latin-1. Other characters (e.g. Bangla names)
 * are dropped from the PDF; the HTML ticket renders them fully. Embed a Unicode font with @pdf-lib/fontkit if needed.
 */
const latin = (font: PDFFont, s: string) => [...s].filter((ch) => { try { font.encodeText(ch); return true; } catch { return false; } }).join("").trim();

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Generated on demand, never stored. Only the owner of an active ticket can download it. */
export async function ticketPdf(participantId: string) {
  const t = await Ticket.findOne({ participantId }).sort({ createdAt: -1 }).lean();
  if (!t) throw notFound("Ticket");
  if (t.status !== "active") throw conflict("This ticket is not active, so it cannot be downloaded.");
  const [p, reg, ev] = await Promise.all([
    Participant.findById(t.participantId).select("fullName studentId participantCategory participantReference").lean(),
    Registration.findById(t.registrationId).select("registrationReference").lean(),
    EventSettings.findById(t.eventId).select("eventName eventDate timezone").lean(),
  ]);
  if (!p || !reg || !ev) throw notFound("Ticket");

  const doc = await PDFDocument.create();
  doc.setTitle(`${ev.eventName} ticket ${t.ticketReference}`);
  doc.setCreator(ev.eventName);
  const page = doc.addPage([420, 640]);
  const [regular, bold, mono] = await Promise.all([doc.embedFont(StandardFonts.Helvetica), doc.embedFont(StandardFonts.HelveticaBold), doc.embedFont(StandardFonts.Courier)]);
  const text = (s: string, x: number, y: number, size: number, font = regular, color = INK) => page.drawText(latin(font, s), { x, y, size, font, color });

  // Header band, same blue as the on-screen ticket.
  page.drawRectangle({ x: 0, y: 540, width: 420, height: 100, color: BLUE });
  text(ev.eventName.toUpperCase(), 28, 598, 26, bold, rgb(1, 1, 1));
  text("E-TICKET", 28, 572, 11, bold, rgb(1, 1, 1));
  text(t.ticketReference, 28, 554, 11, mono, rgb(1, 1, 1));

  // Initials avatar (photos are optional and not stored yet).
  page.drawCircle({ x: 58, y: 488, size: 30, color: rgb(0.93, 0.95, 0.6), borderColor: INK, borderWidth: 2 });
  const ini = latin(bold, initials(p.fullName)) || "?";
  page.drawText(ini, { x: 58 - bold.widthOfTextAtSize(ini, 18) / 2, y: 482, size: 18, font: bold, color: INK });
  text(p.fullName, 100, 494, 16, bold);
  text(CATEGORY[p.participantCategory] ?? p.participantCategory, 100, 476, 11, regular, MUTED);

  const date = ev.eventDate
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: ev.timezone || "Asia/Dhaka" }).format(ev.eventDate)
    : "To be announced";
  const rows: [string, string][] = [
    ["Registration", reg.registrationReference],
    ["Participant", p.participantReference],
    ...(p.studentId ? ([["Student ID", p.studentId]] as [string, string][]) : []),
    ["Date", date],
    ["Venue", event.venue?.name ?? "To be announced"],
  ];
  rows.forEach(([k, v], i) => {
    const y = 436 - i * 22;
    text(k.toUpperCase(), 28, y, 8, bold, MUTED);
    text(v, 120, y, 11, k === "Registration" || k === "Participant" ? mono : regular);
  });

  // QR as vector modules: crisp at any print resolution. Quiet zone of 4 modules.
  const qr = QRCode.create(qrPayloadOf(t), { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const sizePt = 190;
  const cell = sizePt / (n + 8);
  const ox = (420 - sizePt) / 2;
  const oy = 70;
  page.drawRectangle({ x: ox, y: oy, width: sizePt, height: sizePt, color: rgb(1, 1, 1), borderColor: INK, borderWidth: 1 });
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.modules.get(r, c)) page.drawRectangle({ x: ox + (c + 4) * cell, y: oy + sizePt - (r + 5) * cell, width: cell, height: cell, color: INK });
  const note = "Show this code at each checkpoint. It is personal: do not share it.";
  page.drawText(note, { x: (420 - regular.widthOfTextAtSize(note, 9)) / 2, y: 48, size: 9, font: regular, color: MUTED });
  const ver = `Credential v${t.credentialVersion}. Reissued tickets replace earlier copies.`;
  page.drawText(ver, { x: (420 - regular.widthOfTextAtSize(ver, 8)) / 2, y: 32, size: 8, font: regular, color: MUTED });

  return { bytes: await doc.save(), filename: `${t.ticketReference}.pdf` };
}
