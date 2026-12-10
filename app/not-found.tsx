import { CapsuleLink } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <div className="grid min-h-svh place-items-center bg-coral px-4 text-center">
      <div>
        <p className="mono-label">Error 404 · flag not found</p>
        <h1 className="font-display mt-4 text-[clamp(5rem,20vw,16rem)] leading-[0.8] font-bold">404.</h1>
        <p className="mt-6 text-xl">This page isn&apos;t part of the festival, yet.</p>
        <div className="mt-8"><CapsuleLink href="/">Back to SWE-DAY</CapsuleLink></div>
      </div>
    </div>
  );
}
