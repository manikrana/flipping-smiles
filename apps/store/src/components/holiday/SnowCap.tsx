"use client";

import { useEffect, useId, useRef, useState } from "react";

// A dripping cap of snow resting on top of its parent (a button or card).
// Drop it inside any element with `position: relative`; it measures the
// parent and follows its rounded corners, with deeper drapes over the ends
// and a few drips that stay clear of the label.

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function snowPath(w: number, base: number, drape: number, dripMax: number, rand: () => number) {
  let d = `M-2,-2 L${w + 2},-2 L${w + 2},${drape}`;
  let x = w + 2;
  const segs = Math.max(3, Math.round(w / 38));
  const st = (w + 4) / segs;
  for (let i = 0; i < segs; i++) {
    const nx = x - st;
    const dr = base + dripMax * (0.4 + rand() * 0.6);
    const y1 = i === 0 ? drape : base + rand() * 2.5;
    const y2 = i === segs - 1 ? drape : base + rand() * 2.5;
    d += ` C${x - st * 0.2},${y1} ${x - st * 0.28},${dr} ${x - st * 0.5},${dr}`;
    d += ` C${x - st * 0.72},${dr} ${nx + st * 0.2},${y2} ${nx},${y2}`;
    x = nx;
  }
  return d + " Z";
}

export function SnowCap({ seed = 7 }: { seed?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const id = useId().replace(/:/g, "");
  const [box, setBox] = useState<{ w: number; h: number; r: number } | null>(null);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const measure = () =>
      setBox({
        w: host.offsetWidth,
        h: host.offsetHeight,
        r: parseFloat(getComputedStyle(host).borderTopLeftRadius) || 8,
      });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  const over = 3;
  const pile = 6;
  let svgProps = {};
  let body = null;
  if (box && box.w > 0) {
    const radius = Math.min(box.r, box.h / 2);
    const w = box.w + over * 2;
    const h = box.h + pile + over;
    const base = pile + Math.max(6, box.h * 0.17);
    const drape = pile + Math.min(box.h * 0.62, radius + 10);
    const rx = Math.min(radius + over + 2, h / 2);
    svgProps = { width: w, height: h, viewBox: `0 0 ${w} ${h}` };
    body = (
      <>
        <defs>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".6" stopColor="#f3f6fa" />
            <stop offset="1" stopColor="#cfd9e6" />
          </linearGradient>
          <clipPath id={`${id}c`}>
            <rect x="0" y="0" width={w} height={h} rx={rx} ry={Math.min(rx, pile + radius)} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}c)`}>
          <path fill={`url(#${id}g)`} d={snowPath(w, base, drape, box.h * 0.19, seeded(seed))} />
          <path
            fill="none"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinecap="round"
            opacity=".95"
            d={`M${rx * 0.7},2.2 L${w - rx * 0.7},2.2`}
          />
        </g>
      </>
    );
  }

  return (
    <svg
      ref={ref}
      aria-hidden="true"
      className="fs-snowcap"
      style={{ left: -over, top: -pile }}
      {...svgProps}
    >
      {body}
    </svg>
  );
}
