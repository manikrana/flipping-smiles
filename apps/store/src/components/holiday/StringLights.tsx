"use client";

import { useEffect, useRef, useState } from "react";

// A strand of glowing, gently twinkling bulbs draped in scallops. Fills the
// width of its (absolutely positioned) container; the nav hangs it just
// under the header pill.
const COLORS = ["#ff5a4e", "#ffc23d", "#46c06f", "#5aa4ff", "#ff8fc8"];
const SAG = 11;

export function StringLights() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const spans = width ? Math.max(2, Math.round(width / (width < 600 ? 120 : 170))) : 0;
  const sw = spans ? width / spans : 0;
  const per = width < 600 ? 3 : 4;

  let wire = "";
  const bulbs: { x: number; y: number; angle: number; color: string; delay: number }[] = [];
  for (let s = 0; s < spans; s++) {
    const x0 = s * sw;
    wire += `${s === 0 ? `M${x0},0` : ""} Q${x0 + sw / 2},${SAG * 2} ${x0 + sw},0`;
    for (let j = 1; j <= per; j++) {
      const t = j / (per + 1);
      const k = bulbs.length;
      bulbs.push({
        x: x0 + sw * t,
        y: 4 * SAG * t * (1 - t),
        angle: (Math.atan((4 * SAG * (1 - 2 * t)) / sw) * 180) / Math.PI,
        color: COLORS[k % COLORS.length],
        delay: -((k * 0.73) % 3.2),
      });
    }
  }

  return (
    <div ref={ref} aria-hidden="true" className="absolute inset-0 pointer-events-none">
      {width > 0 && (
        <>
          <svg width={width} height={40} className="absolute left-0 top-0 overflow-visible">
            <path d={wire} fill="none" stroke="#8a9a7a" strokeWidth="1.5" opacity=".9" />
          </svg>
          {bulbs.map((b, i) => (
            <span
              key={i}
              className="fs-bulb"
              style={{ left: b.x, top: b.y - 1, transform: `rotate(${b.angle.toFixed(1)}deg)` }}
            >
              <i />
              <b
                style={{
                  background: `radial-gradient(circle at 35% 30%, #fff 0 12%, ${b.color} 45%)`,
                  boxShadow: `0 0 6px 2px ${b.color}, 0 0 18px 5px ${b.color}66`,
                  animationDelay: `${b.delay.toFixed(2)}s`,
                }}
              />
            </span>
          ))}
        </>
      )}
    </div>
  );
}
