import type { GelatoCoverDimensions } from "@/lib/gelato";

// Pure geometry helper shared by every "show the real wraparound cover as a
// two-page spread" preview surface (CoverEditor, PreviewPanel,
// OrderBookPreview). A spread container sized to
// `aspectRatio` and split into two equal-width halves naturally crops each
// half to (almost) exactly the real front/back content zones, because the
// spine sits close to the true midpoint of the wraparound cover by
// construction -- so the halves just need object-position "left center" /
// "right center" (the same convention already used for spread_left/right
// story pages), no per-box percentage math needed. This helper only needs
// to provide the spine band's own position, which does vary with page count.
export function computeCoverZones(dims: GelatoCoverDimensions) {
  const totalWidth = dims.wraparoundInsideSize.width;
  return {
    aspectRatio: `${dims.wraparoundInsideSize.width} / ${dims.wraparoundInsideSize.height}`,
    spineLeftPct: (dims.spineSize.left / totalWidth) * 100,
    spineWidthPct: (dims.spineSize.width / totalWidth) * 100,
  };
}

// Where the printed front/back cover panel sits inside its HALF of a wraparound
// preview (left half = back, right half = front). renderCoverSpread places all
// cover text against these panels, not against the whole half, which also holds
// the edges that fold around the board. Without live geometry, fills the half.
export function coverPanelStyle(dims: GelatoCoverDimensions | null | undefined, side: "front" | "back") {
  const base = { position: "absolute", containerType: "size" } as const;
  if (!dims) return { ...base, inset: 0 };
  const { width: totalW, height: totalH } = dims.wraparoundInsideSize;
  const panel = side === "front" ? dims.contentFrontSize : dims.contentBackSize;
  const half = totalW / 2;
  return {
    ...base,
    left: `${((panel.left - (side === "front" ? half : 0)) / half) * 100}%`,
    top: `${(panel.top / totalH) * 100}%`,
    width: `${(panel.width / half) * 100}%`,
    height: `${(panel.height / totalH) * 100}%`,
  };
}
