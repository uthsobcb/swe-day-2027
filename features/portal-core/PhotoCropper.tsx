"use client";

/**
 * Optional profile/ticket photo: pick → square crop (drag + zoom) → JPEG data URL.
 * The image never leaves the browser. Stored in session-only memory, never persisted.
 */
import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Avatar, Button, Modal } from "@/components/ui/app-kit";

const MAX_MB = 5;
const OUT = 320;
const VIEW = 260;

export function validateImage(file: File) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return "Use a PNG, JPG or WebP image.";
  if (file.size > MAX_MB * 1024 * 1024) return `That image is larger than ${MAX_MB} MB.`;
  return null;
}

export function PhotoPicker({ name, value, onChange, size = 88 }: { name: string; value?: string | null; onChange: (dataUrl: string | null) => void; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = (file?: File) => {
    if (!file) return;
    const e = validateImage(file);
    setError(e);
    if (e) return;
    const r = new FileReader();
    r.onload = () => setSrc(String(r.result));
    r.readAsDataURL(file);
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar name={name || "You"} src={value} size={size} />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" icon={<Camera className="size-4" />} onClick={() => inputRef.current?.click()}>
            {value ? "Change photo" : "Add photo"}
          </Button>
          {value && <Button type="button" variant="ghost" size="sm" icon={<Trash2 className="size-4" />} onClick={() => onChange(null)}>Remove</Button>}
        </div>
        <p className="text-xs text-ink/55">Optional. PNG, JPG or WebP up to {MAX_MB} MB. Preview only: stays in this browser tab, never uploaded.</p>
        {error && <p role="alert" className="text-xs font-semibold text-[#b3261e]">{error}</p>}
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose a photo" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <CropDialog src={src} onClose={() => setSrc(null)} onSave={(d) => { onChange(d); setSrc(null); }} />
    </div>
  );
}

function CropDialog({ src, onClose, onSave }: { src: string | null; onClose: () => void; onSave: (d: string) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!src) return;
    const i = new Image();
    i.onload = () => {
      setImg(i);
      setZoom(1);
      setPos({ x: 0, y: 0 });
    };
    i.src = src;
  }, [src]);

  // base scale so the shorter side fills the square
  const base = img ? VIEW / Math.min(img.width, img.height) : 1;
  const clamp = (p: { x: number; y: number }, z = zoom) => {
    if (!img) return p;
    const w = img.width * base * z, h = img.height * base * z;
    const mx = Math.max(0, (w - VIEW) / 2), my = Math.max(0, (h - VIEW) / 2);
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const ctx = c.getContext("2d")!;
    const k = OUT / VIEW;
    const w = img.width * base * zoom * k, h = img.height * base * zoom * k;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(img, OUT / 2 - w / 2 + pos.x * k, OUT / 2 - h / 2 + pos.y * k, w, h);
  }, [img, zoom, pos, base]);

  return (
    <Modal
      open={!!src}
      onClose={onClose}
      title="Crop your photo"
      description="Drag to position, use the slider to zoom. Arrow keys nudge the image."
      size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => canvas.current && onSave(canvas.current.toDataURL("image/jpeg", 0.85))}>Use photo</Button></>}
    >
      <div className="flex flex-col items-center gap-4">
        <canvas
          ref={canvas}
          width={OUT}
          height={OUT}
          tabIndex={0}
          aria-label="Photo crop area. Use arrow keys to move the image."
          className="cursor-grab touch-none rounded-full border-2 border-ink active:cursor-grabbing"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(e) => { drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => drag.current && setPos(clamp({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }))}
          onPointerUp={() => (drag.current = null)}
          onKeyDown={(e) => {
            const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
            if (d) { e.preventDefault(); setPos((p) => clamp({ x: p.x + d[0], y: p.y + d[1] })); }
          }}
        />
        <label className="flex w-full items-center gap-3 text-sm font-semibold">
          Zoom
          <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => { const z = Number(e.target.value); setZoom(z); setPos((p) => clamp(p, z)); }} className="flex-1 accent-blue" />
        </label>
      </div>
    </Modal>
  );
}
