"use client";

import { useEffect, useState, useRef, useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addPreviewToCart } from "@/app/cart/actions";
import { RichText } from "@/components/RichText";
import { startPreviewGeneration, generatePreviewPage, exportPreviewPdf, type VerticalAlign } from "./actions";
import { TrackedImage } from "@/components/TrackedImage";
import { ShippingNote } from "@/components/ShippingNote";
import { StickyActionBar } from "@/components/StickyActionBar";
import { panelBgStyle } from "@/lib/textPanelBg";
import type { LayoutType, TextStyle, TextPanelBg } from "@/lib/supabase/types";

const FUN_PHRASES = [
  "Painting the opening scene 🎨",
  "Your child just entered the story ✨",
  "Setting the stage… lights, camera, magic! 🎬",
  "The adventure is taking shape 🌟",
  "Adding sparkle to every corner 🪄",
  "Brushing in the final details 🖌️",
  "Your story is coming alive 🎭",
  "Almost there… turning pages 📖",
];

const MAX_REGEN_PER_SLOT = 3;

type PreviewPage = {
  pageNumber: number;
  imageUrl: string | null;
  status: string;
  templateUrl?: string;
  text: string;
  textBgUrl: string | null;
  verticalAlign: VerticalAlign;
};

type SlotState = {
  pageNumber: number;
  templateUrl?: string;
  history: string[]; // imageUrls
  currentIndex: number;
  generating: boolean;
  regensUsed: number;
  error: string | null;
  text: string;
  textBgUrl: string | null;
  verticalAlign: VerticalAlign;
};

function toSlot(page: PreviewPage): SlotState {
  return {
    pageNumber: page.pageNumber,
    templateUrl: page.templateUrl,
    history: page.imageUrl ? [page.imageUrl] : [],
    currentIndex: page.imageUrl ? 0 : -1,
    generating: false,
    regensUsed: page.imageUrl ? 1 : 0,
    error: page.imageUrl ? null : page.status === "failed"
      ? "We couldn't create this preview." : "This preview hasn't finished yet.",
    text: page.text,
    textBgUrl: page.textBgUrl,
    verticalAlign: page.verticalAlign,
  };
}

function isSpreadLayout(layoutType: LayoutType): boolean {
  return layoutType === "spread_left" || layoutType === "spread_right" || layoutType === "spread_left_clean" || layoutType === "spread_right_clean";
}

function isSplitLayout(layoutType: LayoutType): boolean {
  return layoutType === "split_image_left" || layoutType === "split_image_right";
}

// spread_left/spread_left_clean: hero on the LEFT half, so text goes on the
// RIGHT. spread_right/spread_right_clean: mirrored. Matches
// apps/studio/src/app/orders/[id]/OrderBookPreview.tsx's sceneDir mapping.
function spreadTextSide(layoutType: LayoutType): "left" | "right" {
  return layoutType === "spread_left" || layoutType === "spread_left_clean" ? "right" : "left";
}

function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r}, ${g}, ${b}`;
}

function startProgressTimer(onUpdate: (pct: number) => void): () => void {
  const start = Date.now();
  const id = setInterval(() => {
    const elapsed = (Date.now() - start) / 1000;
    let pct: number;
    if (elapsed < 3) pct = (elapsed / 3) * 25;
    else if (elapsed < 15) pct = 25 + ((elapsed - 3) / 12) * 45;
    else if (elapsed < 30) pct = 70 + ((elapsed - 15) / 15) * 20;
    else pct = Math.min(90 + (elapsed - 30) * 0.2, 99);
    onUpdate(Math.round(pct));
  }, 200);
  return () => clearInterval(id);
}

// Shared between the grid slot and the expanded lightbox so both render the
// exact same image + text overlay -- previously the lightbox just showed the
// bare image with no text at all.
function PreviewContent({
  orderId,
  index,
  imageUrl,
  text,
  textBgUrl,
  verticalAlign,
  textStyle,
  textPanelBg,
  layoutType,
}: {
  orderId: string;
  index: number;
  imageUrl: string;
  text: string;
  textBgUrl: string | null;
  verticalAlign: VerticalAlign;
  textStyle: TextStyle;
  textPanelBg: TextPanelBg;
  layoutType: LayoutType;
}) {
  const spread = isSpreadLayout(layoutType);
  const split = isSplitLayout(layoutType);
  const textParagraphStyle: React.CSSProperties = {
    fontFamily: textStyle.fontFamily,
    fontSize: `${textStyle.fontSizePct}cqh`,
    color: textStyle.color,
    fontStyle: textStyle.italic ? "italic" : "normal",
    textAlign: textStyle.alignment,
  };

  return (
    <div className="relative w-full h-full" style={{ containerType: "size" }}>
      {split ? (
        // split_image_left/right: image and text are two genuinely separate
        // pages in print (no shared source image) -- shown side by side here,
        // in the order layoutType implies.
        <div className="w-full h-full flex">
          {layoutType === "split_image_left" ? (
            <>
              <div className="w-1/2 h-full"><TrackedImage context="order_page_preview" orderId={orderId} src={imageUrl} alt={`Preview ${index + 1}`} className="w-full h-full object-cover" /></div>
              <div className="w-1/2 h-full flex items-center justify-center px-[3%] text-center" style={{ containerType: "size", ...panelBgStyle(textPanelBg, textBgUrl) }}>
                <p className="whitespace-pre-wrap leading-relaxed" style={textParagraphStyle}><RichText text={text} fontFamily={textStyle.fontFamily} /></p>
              </div>
            </>
          ) : (
            <>
              <div className="w-1/2 h-full flex items-center justify-center px-[3%] text-center" style={{ containerType: "size", ...panelBgStyle(textPanelBg, textBgUrl) }}>
                <p className="whitespace-pre-wrap leading-relaxed" style={textParagraphStyle}><RichText text={text} fontFamily={textStyle.fontFamily} /></p>
              </div>
              <div className="w-1/2 h-full"><TrackedImage context="order_page_preview" orderId={orderId} src={imageUrl} alt={`Preview ${index + 1}`} className="w-full h-full object-cover" /></div>
            </>
          )}
        </div>
      ) : spread ? (
        // spread_*: one continuous image already shows both halves -- text
        // overlays the non-hero half (spreadTextSide), same pill treatment
        // as the real print/admin preview.
        <>
          <TrackedImage context="order_page_preview" orderId={orderId} src={imageUrl} alt={`Preview ${index + 1}`} className="w-full h-full object-cover" />
          <div
            className="absolute flex justify-center px-[3%] text-center"
            style={{
              ...(spreadTextSide(layoutType) === "left" ? { left: 0, right: "50%" } : { left: "50%", right: 0 }),
              // Mirrors the studio preview and print composite: top/bottom sit 6% in from the edge.
              ...(verticalAlign === "top"
                ? { top: "6%", bottom: "auto", alignItems: "flex-start" }
                : verticalAlign === "center"
                ? { top: 0, bottom: 0, alignItems: "center" }
                : { top: "auto", bottom: "6%", alignItems: "flex-end" }),
            }}
          >
            <p
              className="whitespace-pre-wrap leading-relaxed"
              style={{
                ...textParagraphStyle,
                // Padding and corners scale with the image (cqh), like the font. Fixed
                // px-5/py-4/rounded-2xl made the box look much bigger on small preview
                // cards than in the full-size view. Values match the old look at full size.
                padding: "2.5cqh 3cqh",
                borderRadius: "2.5cqh",
                ...(textStyle.textBoxBg !== "none" ? { backgroundColor: "rgba(255,255,255,0.65)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" } : {}),
              }}
            >
              <RichText text={text} fontFamily={textStyle.fontFamily} />
            </p>
          </div>
        </>
      ) : (
        // overlay_bottom: bottom text band directly on the image. Percentages
        // (25% panel height, 4% bottom margin, 3% horizontal padding, 6cqh
        // vertical padding) mirror apps/studio's composite.ts buildSvgOverlay()
        // math exactly, so this matches the real print output.
        <>
          <TrackedImage context="order_page_preview" orderId={orderId} src={imageUrl} alt={`Preview ${index + 1}`} className="w-full h-full object-cover" />
          <div
            className="absolute left-0 right-0"
            // Same top/centre/bottom placement as composite.ts buildSvgOverlay (4% margin).
            style={{ height: "25%", ...(verticalAlign === "top" ? { top: "4%" } : verticalAlign === "center" ? { top: "37.5%" } : { bottom: "4%" }), backgroundColor: `rgba(${hexToRgb(textStyle.bgColor)}, ${textStyle.bgOpacity})`, containerType: "size" }}
          >
            <div className="w-full h-full flex items-center justify-center" style={{ paddingLeft: "3%", paddingRight: "3%", paddingTop: "6cqh", paddingBottom: "6cqh", boxSizing: "border-box" }}>
              <p className="whitespace-pre-wrap leading-relaxed" style={textParagraphStyle}><RichText text={text} fontFamily={textStyle.fontFamily} /></p>
            </div>
          </div>
        </>
      )}
      {(spread || split) && (
        // Mild center crease -- spread/split layouts print as two facing
        // pages, so a faint gutter shadow reads as "this is a book", not a
        // single flat photo.
        <div
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1.5%] pointer-events-none"
          style={{
            background:
              "linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.06) 40%, rgba(0,0,0,0.09) 50%, rgba(0,0,0,0.06) 60%, rgba(0,0,0,0) 100%)",
          }}
        />
      )}
    </div>
  );
}

function PreviewSlot({
  orderId,
  index,
  templateUrl,
  imageUrl,
  text,
  textBgUrl,
  verticalAlign,
  textStyle,
  textPanelBg,
  generating,
  progress,
  phraseIndex,
  history,
  currentIndex,
  canRegen,
  regensLeft,
  layoutType,
  onRegen,
  onNavigate,
  onExpand,
}: {
  orderId: string;
  index: number;
  templateUrl: string | undefined;
  imageUrl: string | null;
  text: string;
  textBgUrl: string | null;
  verticalAlign: VerticalAlign;
  textStyle: TextStyle;
  textPanelBg: TextPanelBg;
  generating: boolean;
  progress: number;
  phraseIndex: number;
  history: string[];
  currentIndex: number;
  canRegen: boolean;
  regensLeft: number;
  layoutType: LayoutType;
  onRegen: () => void;
  onNavigate: (dir: -1 | 1) => void;
  onExpand: () => void;
}) {
  const showImage = !generating && imageUrl;
  const spread = isSpreadLayout(layoutType);
  const split = isSplitLayout(layoutType);

  return (
    <div
      className="relative rounded-2xl overflow-hidden border border-ink/5"
      style={{ aspectRatio: spread || split ? "2 / 1" : "4 / 3", containerType: "size" }}
    >
      {showImage ? (
        <PreviewContent
          orderId={orderId}
          index={index}
          imageUrl={imageUrl}
          text={text}
          textBgUrl={textBgUrl}
          verticalAlign={verticalAlign}
          textStyle={textStyle}
          textPanelBg={textPanelBg}
          layoutType={layoutType}
        />
      ) : (
        <>
          {templateUrl ? (
            <img src={templateUrl} alt="" className="w-full h-full object-cover blur-md scale-105 brightness-75" />
          ) : (
            <div className="w-full h-full bg-gradient-to-b from-brand-50 to-brand-100" />
          )}
          {generating && <div className="absolute inset-0 bg-black/20 flex flex-col items-center justify-center gap-3">
            <div className="relative w-20 h-20">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 120 120">
                <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="8" className="text-white/20" />
                <circle
                  cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="8"
                  className="text-white transition-all duration-300"
                  strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 52}`}
                  strokeDashoffset={`${2 * Math.PI * 52 * (1 - progress / 100)}`}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-white">
                {progress}%
              </span>
            </div>
            <p className="text-sm font-medium text-white/90 animate-pulse px-6 text-center drop-shadow">
              {FUN_PHRASES[phraseIndex]}
            </p>
          </div>}
          {generating && <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/15 to-transparent" />
          </div>}
        </>
      )}

      {/* Label + expand */}
      <div className="absolute top-3 left-3 bg-white/80 backdrop-blur-sm text-xs font-semibold text-ink/60 px-2.5 py-1 rounded-full">
        Preview {index + 1}
      </div>
      {showImage && (
        <button
          onClick={onExpand}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 flex items-center justify-center transition-colors"
        >
          <span className="text-white text-sm">⤢</span>
        </button>
      )}

      {/* Controls overlay — bottom bar */}
      {showImage && (
        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/50 to-transparent pt-8 pb-3 px-3 flex items-center justify-between z-10">
          {/* Nav arrows */}
          <div className="flex items-center gap-1.5">
            {history.length > 1 && (
              <>
                <button
                  onClick={() => onNavigate(-1)}
                  disabled={currentIndex === 0}
                  className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/40 flex items-center justify-center text-white text-sm disabled:opacity-30 transition-colors"
                >
                  ‹
                </button>
                <span className="text-xs text-white/70 mx-1">{currentIndex + 1}/{history.length}</span>
                <button
                  onClick={() => onNavigate(1)}
                  disabled={currentIndex === history.length - 1}
                  className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/40 flex items-center justify-center text-white text-sm disabled:opacity-30 transition-colors"
                >
                  ›
                </button>
              </>
            )}
          </div>

          {/* Regen button */}
          {canRegen && (
            <button
              onClick={onRegen}
              className="text-xs bg-white/20 hover:bg-white/40 text-white font-medium px-3 py-1.5 rounded-full transition-colors backdrop-blur-sm"
            >
              ↺ Regenerate ({regensLeft})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PreviewGenerator({
  orderId,
  existingPages,
  canGenerate,
  totalPages,
  priceUsd,
  heroName,
  bookSlug,
  layoutType,
  textStyle,
  textPanelBg,
}: {
  orderId: string;
  existingPages: PreviewPage[];
  canGenerate: boolean;
  totalPages: number;
  priceUsd: number;
  heroName: string;
  bookSlug: string;
  layoutType: LayoutType;
  textStyle: TextStyle;
  textPanelBg: TextPanelBg;
}) {
  const router = useRouter();
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [slots, setSlots] = useState(() => existingPages.map(toSlot));
  const [initializing, setInitializing] = useState(canGenerate && existingPages.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkingOut, startCheckout] = useTransition();
  const startedRef = useRef(false);
  const [globalPhraseIndex, setGlobalPhraseIndex] = useState(0);
  const isGenerating = initializing || slots.some((slot) => slot.generating);

  useEffect(() => {
    if (!isGenerating) return;
    const timer = setInterval(() => {
      setGlobalPhraseIndex((i) => (i + 1) % FUN_PHRASES.length);
    }, 3500);
    return () => clearInterval(timer);
  }, [isGenerating]);

  const [slotProgress, setSlotProgress] = useState<Record<number, number>>({});
  const progressTimers = useRef(new Map<number, () => void>());
  useEffect(() => {
    const timers = progressTimers.current;
    return () => timers.forEach((stop) => stop());
  }, []);

  const generateSlot = useCallback(async (pageNumber: number, regenerate = false) => {
    if (progressTimers.current.has(pageNumber)) return;
    setSlots((prev) => prev.map((slot) =>
      slot.pageNumber === pageNumber ? { ...slot, generating: true, error: null } : slot
    ));
    setSlotProgress((prev) => ({ ...prev, [pageNumber]: 0 }));
    const stopProgress = startProgressTimer((pct) =>
      setSlotProgress((prev) => ({ ...prev, [pageNumber]: pct }))
    );
    progressTimers.current.set(pageNumber, stopProgress);
    try {
      const result = await generatePreviewPage(orderId, pageNumber, regenerate);
      if (result.busy) {
        setSlots((prev) => prev.map((slot) => slot.pageNumber === pageNumber
          ? { ...slot, generating: false, error: "This preview is still being created. Check again in a moment." }
          : slot));
      } else {
        const imageUrl = result.imageUrl;
        setSlots((prev) => prev.map((slot) => slot.pageNumber === pageNumber
          ? {
              ...slot, generating: false, history: [...slot.history, imageUrl],
              currentIndex: slot.history.length, regensUsed: slot.regensUsed + 1,
            }
          : slot));
      }
    } catch (err) {
      console.error(`[preview] page ${pageNumber}:`, (err as Error).message);
      setSlots((prev) => prev.map((slot) =>
        slot.pageNumber === pageNumber
          ? {
              ...slot,
              generating: false,
              error: slot.history.length
                ? "We couldn't create a new version. Your previous preview is still here."
                : "We couldn't create this preview.",
            }
          : slot
      ));
    } finally {
      stopProgress();
      progressTimers.current.delete(pageNumber);
    }
  }, [orderId]);

  const runInitialGeneration = useCallback(async () => {
    setInitializing(true);
    setError(null);
    try {
      const pages = await startPreviewGeneration(orderId);
      setSlots(pages.map(toSlot));
      await Promise.allSettled(pages.filter((page) => page.status === "pending" && !page.imageUrl)
        .map((page) => generateSlot(page.pageNumber)));
    } catch (err) {
      console.error("[preview]", (err as Error).message);
      setError("We couldn't prepare your previews.");
    } finally {
      setInitializing(false);
    }
  }, [generateSlot, orderId]);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!canGenerate || existingPages.length > 0 || startedRef.current) return;
    startedRef.current = true;
    void runInitialGeneration();
  }, [canGenerate, existingPages.length, runInitialGeneration]);

  function navigateSlot(slotIndex: number, dir: -1 | 1) {
    setSlots((prev) => prev.map((s, i) =>
      i === slotIndex
        ? { ...s, currentIndex: Math.max(0, Math.min(s.history.length - 1, s.currentIndex + dir)) }
        : s
    ));
  }

  const allDone = !isGenerating && slots.length > 0 && slots.every((s) => s.history.length > 0);
  const pagesLeft = totalPages - slots.length;
  const spread = isSpreadLayout(layoutType);
  const split = isSplitLayout(layoutType);
  const wide = spread || split;

  const expandedSlot = expandedIndex !== null ? slots[expandedIndex] : null;
  const expandedUrl = expandedSlot ? expandedSlot.history[expandedSlot.currentIndex] ?? null : null;

  function handleCheckout() {
    if (!allDone || checkingOut) return;

    setCheckoutError(null);
    startCheckout(async () => {
      try {
        const result = await addPreviewToCart(orderId);
        if ("error" in result) {
          setCheckoutError(result.error);
          return;
        }
        router.push("/cart");
      } catch {
        setCheckoutError("We couldn't add your book to the cart. Please try again.");
      }
    });
  }

  return (
    <div className="space-y-5">
      {expandedUrl && expandedIndex !== null && expandedSlot && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6" onClick={() => setExpandedIndex(null)}>
          <div
            className="relative rounded-2xl shadow-2xl overflow-hidden"
            style={wide ? { aspectRatio: "2 / 1", maxWidth: "90vw", maxHeight: "90vh", width: "90vw" } : { aspectRatio: "4 / 3", maxWidth: "42rem", width: "100%" }}
            onClick={(e) => e.stopPropagation()}
          >
            <PreviewContent
              orderId={orderId}
              index={expandedIndex}
              imageUrl={expandedUrl}
              text={expandedSlot.text}
              textBgUrl={expandedSlot.textBgUrl}
              verticalAlign={expandedSlot.verticalAlign}
              textStyle={textStyle}
              textPanelBg={textPanelBg}
              layoutType={layoutType}
            />
          </div>
          <button onClick={() => setExpandedIndex(null)} className="absolute top-4 right-4 text-white text-2xl leading-none">✕</button>
        </div>
      )}

      {/* Preview slots */}
      {(slots.length > 0 || initializing) && (
        <div
          className="space-y-4"
          // Wide (spread) cards break out of the narrow page column to ~75% of the
          // expanded view (which is min(90vw, 90vh x 2)), centered; never narrower
          // than the column itself, so phones are unchanged.
          style={wide ? { width: "max(100%, min(67.5vw, 135vh))", position: "relative", left: "50%", transform: "translateX(-50%)" } : undefined}
        >
          {(slots.length > 0 ? slots : Array.from({ length: 2 }, () => null)).map((slot, i) => {
            const generating = slot?.generating ?? true;
            const imageUrl = slot && !generating ? slot.history[slot.currentIndex] ?? null : null;

            return (
              <div key={slot?.pageNumber ?? `placeholder-${i}`} className="space-y-2">
              <PreviewSlot
                orderId={orderId}
                index={i}
                templateUrl={slot?.templateUrl}
                imageUrl={imageUrl}
                text={slot?.text ?? ""}
                textBgUrl={slot?.textBgUrl ?? null}
                verticalAlign={slot?.verticalAlign ?? "bottom"}
                textStyle={textStyle}
                textPanelBg={textPanelBg}
                generating={generating}
                progress={slot ? slotProgress[slot.pageNumber] ?? 0 : 0}
                phraseIndex={globalPhraseIndex}
                history={slot?.history ?? []}
                currentIndex={slot?.currentIndex ?? 0}
                canRegen={!!slot && canGenerate && !slot.generating && !slot.error && slot.regensUsed < MAX_REGEN_PER_SLOT}
                regensLeft={slot ? MAX_REGEN_PER_SLOT - slot.regensUsed : 0}
                layoutType={layoutType}
                onRegen={() => { if (slot) void generateSlot(slot.pageNumber, true); }}
                onNavigate={(dir) => navigateSlot(i, dir)}
                onExpand={() => setExpandedIndex(i)}
              />
              {/* This page's own error, right under its card (not in a list after all of them). */}
              {slot?.error && !slot.generating && (
                <div className="mx-auto max-w-2xl flex flex-wrap items-center justify-between gap-3 bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-sm text-red-700">
                  <p role="status">{slot.error}</p>
                  {canGenerate && (
                    <button type="button" onClick={() => void generateSlot(slot.pageNumber, slot.history.length > 0)}
                      className="rounded-xl bg-brand-500 hover:bg-brand-600 px-4 py-2 text-sm font-semibold text-white">
                      Retry preview {i + 1}
                    </button>
                  )}
                </div>
              )}
              </div>
            );
          })}
        </div>
      )}

      {/* Global error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-center space-y-3">
          <p className="text-sm text-red-700">{error}</p>
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => void runInitialGeneration()}
              className="text-sm bg-brand-500 hover:bg-brand-600 text-white font-semibold px-5 py-2.5 rounded-2xl transition-colors"
            >
              Try again
            </button>
            <a href={`/books/${bookSlug}`} className="text-sm text-ink/40 hover:text-ink transition-colors">
              ← Back to book
            </a>
          </div>
        </div>
      )}

      {allDone && canGenerate && (
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={async () => {
              try {
                const url = await exportPreviewPdf(orderId);
                window.open(url, "_blank");
              } catch {
                // silent fail
              }
            }}
            className="text-sm border border-ink/10 text-ink/50 hover:text-brand-500 hover:border-brand-300 font-medium px-5 py-2.5 rounded-2xl transition-colors"
          >
            Download PDF
          </button>
          <a
            href={`/books/${bookSlug}/create`}
            className="text-sm border border-ink/10 text-ink/50 hover:text-purple-500 hover:border-purple-300 font-medium px-5 py-2.5 rounded-2xl transition-colors"
          >
            ← Change the character
          </a>
        </div>
      )}

      {allDone && canGenerate && pagesLeft > 0 && (
        <div className="rounded-3xl border-2 border-dashed border-ink/20 px-5 py-6 text-center">
          <div className="mb-3 flex justify-center gap-2" aria-hidden="true">
            {Array.from({ length: Math.min(pagesLeft, 4) }, (_, i) => (
              <span key={i} className="flex h-10 w-16 items-center justify-center rounded-lg bg-ink/10 text-sm">🔒</span>
            ))}
          </div>
          <p className="font-display text-lg font-semibold text-ink">
            {pagesLeft} more {wide ? (pagesLeft === 1 ? "scene" : "scenes") : (pagesLeft === 1 ? "page" : "pages")} in {heroName}&apos;s story
          </p>
          <p className="mt-1 text-sm text-ink/60">We finish the rest once you order.</p>
        </div>
      )}

      {canGenerate && (
        <div id="order-card" className="bg-white rounded-3xl border border-ink/5 shadow-card p-6 text-center space-y-4">
          <h3 className="text-lg font-bold text-ink">
            Love {heroName}&apos;s adventure?
          </h3>
          <p className="text-sm text-ink/50">
            Get the full hardcover book with {heroName} as the star of every scene.
          </p>
          <p className="flex items-baseline justify-center gap-1.5">
            <span className="font-bold text-ink">${priceUsd}</span>
            <ShippingNote />
          </p>
          <button
            type="button"
            onClick={handleCheckout}
            disabled={!allDone || checkingOut}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 py-4 text-base font-bold text-white shadow-warm transition-all enabled:hover:scale-[1.02] enabled:hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-ink/10 disabled:text-ink/60 disabled:shadow-none"
          >
            {isGenerating && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" />}
            {checkingOut ? "Adding to cart…" : `Order ${heroName}'s book`}
          </button>
          {checkoutError && <p role="alert" className="text-sm text-red-600">{checkoutError}</p>}
          <p role="status" className="text-xs text-ink/60">
            {allDone ? "Preview ready. Printed and shipped to your door." : isGenerating
              ? "You can order as soon as your preview is ready."
              : error ? "Use Try again above to continue." : "Retry the unfinished preview above to continue."}
          </p>
          {allDone && (
            <a href="/books" className="inline-block text-xs text-ink/40 hover:text-brand-600 transition-colors">
              Browse more books
            </a>
          )}
        </div>
      )}

      {allDone && canGenerate && (
        <StickyActionBar watchId="order-card">
          <button type="button" onClick={handleCheckout} disabled={checkingOut}
            className="w-full rounded-2xl bg-brand-500 px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60">
            {checkingOut ? "Adding to cart…" : `Order ${heroName}'s book · $${priceUsd}`}
          </button>
        </StickyActionBar>
      )}

      <style jsx>{`
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        .animate-shimmer {
          animation: shimmer 2s infinite;
        }
      `}</style>
    </div>
  );
}
