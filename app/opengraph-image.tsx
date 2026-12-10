import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "SWE-DAY 2027: Build. Compete. Connect. Celebrate.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/branding/swe-logo.png"));
  const src = `data:image/png;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#FAFAF5", padding: 60, fontFamily: "sans-serif", position: "relative" }}>
        <div style={{ position: "absolute", right: -120, top: 210, width: 760, height: 380, borderRadius: 999, background: "#3C73BE", border: "8px solid #151515" }} />
        <div style={{ position: "absolute", right: 120, top: 60, width: 110, height: 110, borderRadius: 999, background: "#FCE45C", border: "6px solid #151515" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <img src={src} width={180} height={99} alt="" />
          <div style={{ fontSize: 26, letterSpacing: 4, color: "#3C73BE", fontWeight: 700 }}>THE ULTIMATE SOFTWARE ENGINEERING EXPERIENCE</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 210, fontWeight: 900, lineHeight: 0.85, letterSpacing: -10, color: "#151515" }}>SWE-DAY</div>
          <div style={{ fontSize: 210, fontWeight: 900, lineHeight: 0.85, letterSpacing: -10, color: "#FAFAF5", marginLeft: 420 }}>2027.</div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {[["Build.", "#FCE45C"], ["Compete.", "#B9F568"], ["Connect.", "#B5A2FF"], ["Celebrate.", "#FF8D86"]].map(([t, c]) => (
            <div key={t} style={{ background: c, border: "4px solid #151515", borderRadius: 999, padding: "8px 22px", fontSize: 32, fontWeight: 800 }}>{t}</div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
