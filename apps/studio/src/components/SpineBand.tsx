"use client";

import { useEffect, useState } from "react";
import { spineText } from "@kitabee/core";
import { getSpineAppearance } from "@/app/stories/book/actions";
import type { GelatoCoverDimensions } from "@/lib/gelato";

type Appearance = { spineColor: string; spineTextColor: string };

// The spine as renderCoverSpread prints it: color sampled from the art, title
// reading bottom to top at half the spine's width, on the panel only (not the
// edges that fold around the board). Place inside the full wraparound.
export function SpineBand({ coverUrl, dims, title, subtitle, fontFamily }: {
  coverUrl: string | null | undefined;
  dims: GelatoCoverDimensions | null | undefined;
  title: string;
  subtitle: string;
  fontFamily: string;
}) {
  const [appearance, setAppearance] = useState<Appearance | null>(null);
  useEffect(() => {
    if (!coverUrl || !dims) { setAppearance(null); return; }
    let cancelled = false;
    getSpineAppearance(coverUrl, dims)
      .then((result) => { if (!cancelled) setAppearance(result); })
      .catch(() => { if (!cancelled) setAppearance(null); });
    return () => { cancelled = true; };
  }, [coverUrl, dims]);

  if (!dims) return <div className="absolute inset-y-0 bg-gray-800 pointer-events-none" style={{ left: "49%", width: "2%" }} />;

  const { wraparoundInsideSize: total, spineSize: spine } = dims;
  const cx = spine.left + spine.width / 2;
  const cy = spine.top + spine.height / 2;
  const fontSize = spine.width * 0.5;
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${total.width} ${total.height}`}
      preserveAspectRatio="none"
    >
      <rect x={spine.left} y={spine.top} width={spine.width} height={spine.height} fill={appearance?.spineColor ?? "#1f2937"} />
      {appearance && (
        <text
          x={cx} y={cy + fontSize * 0.35} transform={`rotate(-90 ${cx} ${cy})`}
          textAnchor="middle" fontSize={fontSize} fill={appearance.spineTextColor}
          style={{ fontFamily, fontWeight: 400, fontSynthesis: "none" }}
        >
          {spineText(title, subtitle)}
        </text>
      )}
    </svg>
  );
}
