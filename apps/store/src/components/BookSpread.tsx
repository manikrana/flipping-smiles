import { RichText } from "./RichText";
import { TrackedImage } from "./TrackedImage";
import { panelBgStyle } from "@/lib/textPanelBg";
import type { LayoutType, TextStyle, TextPanelBg } from "@/lib/supabase/types";

export type VerticalAlign = "top" | "center" | "bottom";

export function isSpreadLayout(layoutType: LayoutType): boolean {
  return layoutType === "spread_left" || layoutType === "spread_right" || layoutType === "spread_left_clean" || layoutType === "spread_right_clean";
}

export function isSplitLayout(layoutType: LayoutType): boolean {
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

// One finished page or spread, with its story text where it prints. Shared by
// the customer's preview (cards and lightbox) and the sample pages on the book
// page, so they can never drift apart. Fills its parent; the text scales with it.
export function BookSpread({
  image,
  imageUrl,
  text,
  textBgUrl,
  verticalAlign,
  textStyle,
  textPanelBg,
  layoutType,
}: {
  /** Alt text, and where the picture appears (for failed-image reports). */
  image: { alt: string; context: string; orderId?: string; storyId?: string };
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
              <div className="w-1/2 h-full"><TrackedImage {...image} src={imageUrl} className="w-full h-full object-cover" /></div>
              <div className="w-1/2 h-full flex items-center justify-center px-[3%] text-center" style={{ containerType: "size", ...panelBgStyle(textPanelBg, textBgUrl) }}>
                <p className="whitespace-pre-wrap leading-relaxed" style={textParagraphStyle}><RichText text={text} fontFamily={textStyle.fontFamily} /></p>
              </div>
            </>
          ) : (
            <>
              <div className="w-1/2 h-full flex items-center justify-center px-[3%] text-center" style={{ containerType: "size", ...panelBgStyle(textPanelBg, textBgUrl) }}>
                <p className="whitespace-pre-wrap leading-relaxed" style={textParagraphStyle}><RichText text={text} fontFamily={textStyle.fontFamily} /></p>
              </div>
              <div className="w-1/2 h-full"><TrackedImage {...image} src={imageUrl} className="w-full h-full object-cover" /></div>
            </>
          )}
        </div>
      ) : spread ? (
        // spread_*: one continuous image already shows both halves -- text
        // overlays the non-hero half (spreadTextSide), same pill treatment
        // as the real print/admin preview.
        <>
          <TrackedImage {...image} src={imageUrl} className="w-full h-full object-cover" />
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
          <TrackedImage {...image} src={imageUrl} className="w-full h-full object-cover" />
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
