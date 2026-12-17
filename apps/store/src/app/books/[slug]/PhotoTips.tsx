"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Photo guidance for the upload step: one tip at a time inside the upload box
// (so the box stays compact), and a "Photo tips" sheet with every tip plus a
// good vs. not-so-good example strip. Tips target what actually hurts our
// results: likeness comes from this one photo, and the hairstyle is copied.

const MAIN_TIPS = [
  { icon: "🙂", text: "Face clearly visible, looking at the camera" },
  { icon: "☀️", text: "Good, even light — daylight near a window is ideal" },
  { icon: "👤", text: "Just your child — crop out others" },
  { icon: "💇", text: "The hairstyle you want in the book" },
];

const MORE_TIPS = [
  { icon: "👓", text: "Wears glasses? Keep them on — they'll be in the book. No sunglasses, hats or face paint." },
  { icon: "📱", text: "A recent, sharp original — not a screenshot, filter or beauty mode." },
  { icon: "📏", text: "Head and shoulders is plenty — no need for a full-body shot." },
];

/** Single tip that fades to the next every few seconds, with position dots. */
export function RotatingPhotoTip() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % MAIN_TIPS.length), 3500);
    return () => clearInterval(id);
  }, []);
  const tip = MAIN_TIPS[i];
  return (
    <div aria-live="polite">
      <div className="mt-3 h-10 flex items-center justify-center">
        <p key={i} className="text-xs text-ink/70 leading-snug max-w-[15rem] mx-auto [animation:photo-tip-in_0.4s_ease-out]">
          <span aria-hidden>{tip.icon}</span>&nbsp; {tip.text}
        </p>
      </div>
      <div className="flex justify-center gap-1.5 mt-1" aria-hidden>
        {MAIN_TIPS.map((_, j) => (
          <span key={j} className={`h-1.5 rounded-full transition-all ${j === i ? "w-4 bg-brand-400" : "w-1.5 bg-ink/15"}`} />
        ))}
      </div>
      <style>{`@keyframes photo-tip-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

/** "📸 Photo tips" link that opens a bottom sheet (centered dialog on desktop). */
export function PhotoTipsLink({ onChoosePhoto }: { onChoosePhoto: () => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 mx-auto flex items-center gap-1.5 text-sm font-medium text-brand-600 underline underline-offset-4 decoration-brand-300 hover:text-brand-700"
      >
        <span aria-hidden>📸</span> Photo tips
      </button>

      {/* Portal to <body>: the form's glass cards use backdrop blur, which
          would trap a position:fixed sheet inside the card. */}
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Photo tips">
          <div className="absolute inset-0 bg-black/45" onClick={() => setOpen(false)} />
          <div className="fs-keep-white relative w-full sm:max-w-md max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-white text-[#1A1A1A] px-5 pt-3 pb-[calc(1.75rem+env(safe-area-inset-bottom))] shadow-xl">
            <div className="mx-auto w-10 h-1.5 rounded-full bg-black/15 sm:hidden" />
            <div className="flex items-center justify-between mt-3">
              <h3 className="font-display text-xl">Photo tips</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-black/40 hover:text-black/70 text-xl leading-none" aria-label="Close">✕</button>
            </div>
            <p className="text-sm text-black/50 mt-0.5">A good photo = a hero who looks just like your child.</p>

            <div className="grid grid-cols-3 gap-2.5 mt-4">
              <Example label="✓ Great" good><FaceArt glasses /></Example>
              <Example label="✕ Group photo"><GroupArt /></Example>
              <Example label="✕ Too dark"><FaceArt dark /></Example>
            </div>

            <ul className="mt-4 space-y-2.5">
              {MAIN_TIPS.map((t) => (
                <li key={t.text} className="flex gap-3 text-sm leading-snug"><span className="w-5 text-center" aria-hidden>{t.icon}</span><span className="font-medium">{t.text}</span></li>
              ))}
              {MORE_TIPS.map((t) => (
                <li key={t.text} className="flex gap-3 text-sm leading-snug"><span className="w-5 text-center" aria-hidden>{t.icon}</span><span className="text-black/65">{t.text}</span></li>
              ))}
            </ul>

            <p className="mt-4 text-xs text-black/40">JPG, PNG or WEBP, up to 10MB.</p>

            <button
              type="button"
              onClick={() => { setOpen(false); onChoosePhoto(); }}
              className="mt-3 w-full rounded-full bg-[#1A1A1A] text-white py-3 text-sm font-semibold hover:bg-black"
            >
              Got it — choose a photo
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function Example({ label, good, children }: { label: string; good?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <div className={`aspect-square rounded-xl overflow-hidden ${good ? "ring-2 ring-green-500" : "ring-1 ring-black/10"}`}>{children}</div>
      <div className={`text-xs mt-1.5 text-center ${good ? "font-semibold text-green-700" : "text-red-600"}`}>{label}</div>
    </div>
  );
}

// Simple drawn faces (not real children) for the example strip.
function Face({ skin, hair, dim, glasses, x = 0, scale = 1 }: { skin: string; hair: string; dim?: boolean; glasses?: boolean; x?: number; scale?: number }) {
  const o = dim ? 0.45 : 1;
  return (
    <g transform={`translate(${x},0) scale(${scale})`} opacity={o}>
      <circle cx="40" cy="44" r="24" fill={skin} />
      <path d="M16 40 Q18 14 40 14 Q62 14 64 40 Q58 26 40 26 Q22 26 16 40Z" fill={hair} />
      <circle cx="31" cy="45" r="2.6" fill="#2b2b2b" />
      <circle cx="49" cy="45" r="2.6" fill="#2b2b2b" />
      <path d="M32 55 Q40 61 48 55" stroke="#2b2b2b" strokeWidth="2" fill="none" strokeLinecap="round" />
      {glasses && (
        <g fill="none" stroke="#3b3b3b" strokeWidth="1.8"><circle cx="31" cy="45" r="6" /><circle cx="49" cy="45" r="6" /><path d="M37 45h6" /></g>
      )}
      <path d="M14 80 Q40 62 66 80Z" fill="#7aa0d8" />
    </g>
  );
}
function FaceArt({ glasses, dark }: { glasses?: boolean; dark?: boolean }) {
  return (
    <svg viewBox="0 0 80 80" className="w-full h-full" aria-hidden>
      <rect width="80" height="80" fill={dark ? "#2c2f3a" : "#FDF3E1"} />
      <Face skin="#E8B98F" hair="#4a2f1d" glasses={glasses} dim={dark} />
    </svg>
  );
}
function GroupArt() {
  return (
    <svg viewBox="0 0 80 80" className="w-full h-full" aria-hidden>
      <rect width="80" height="80" fill="#EEF2F7" />
      <Face skin="#d9a57a" hair="#2a1b10" x={-14} scale={0.62} />
      <Face skin="#E8B98F" hair="#4a2f1d" x={22} scale={0.62} />
      <Face skin="#c98d63" hair="#111" x={48} scale={0.62} />
    </svg>
  );
}
