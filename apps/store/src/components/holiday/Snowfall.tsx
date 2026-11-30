"use client";

import { useEffect, useRef } from "react";

// Faint, six-armed snowflakes drifting over the whole page. One fixed
// canvas, clicks pass through. Flakes are pre-rendered once per size and
// stamped each frame. Stops animating for prefers-reduced-motion and while
// the tab is hidden.
const SIZES = [9, 12, 14, 19];

function makeSprite(size: number, dpr: number) {
  const c = document.createElement("canvas");
  c.width = c.height = Math.ceil(size * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  g.translate(size / 2, size / 2);
  g.lineCap = "round";
  const r = size * 0.42;
  const lw = Math.max(0.7, size / 17);
  const arms = () => {
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const p = (x: number, y: number) => [x * cs - y * sn, x * sn + y * cs];
      const [tx, ty] = p(0, -r);
      const [mx, my] = p(0, -r * 0.5);
      const [b1x, b1y] = p(-r * 0.3, -r * 0.78);
      const [b2x, b2y] = p(r * 0.3, -r * 0.78);
      g.moveTo(0, 0);
      g.lineTo(tx, ty);
      g.moveTo(mx, my);
      g.lineTo(b1x, b1y);
      g.moveTo(mx, my);
      g.lineTo(b2x, b2y);
    }
  };
  // Icy-blue edge so the white flake still reads on light surfaces.
  arms();
  g.strokeStyle = "rgba(96,132,176,0.45)";
  g.lineWidth = lw + 0.9;
  g.stroke();
  arms();
  g.strokeStyle = "#ffffff";
  g.lineWidth = lw;
  g.stroke();
  return c;
}

type Flake = { s: number; z: number; x: number; y: number; vy: number; w: number; r: number; vr: number; a: number };

export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Phones and tablets: fewer flakes, lower canvas resolution and ~30fps
    // instead of 60, to keep the snow light on battery and slower GPUs.
    const mobile = window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
    const frameMs = mobile ? 1000 / 30 : 0;
    const speed = mobile ? 2 : 1; // half the frames, so move twice as far per frame
    let last = 0;
    const sprites = SIZES.map((s) => makeSprite(s, dpr));
    let W = 0;
    let H = 0;
    let raf = 0;

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (f: Partial<Flake>, top: boolean): Flake => {
      const t = Math.random();
      const s = t < 0.4 ? 0 : t < 0.72 ? 1 : t < 0.92 ? 2 : 3;
      const z = SIZES[s];
      return Object.assign(f, {
        s,
        z,
        x: Math.random() * W,
        y: top ? -z : Math.random() * H,
        vy: 0.3 + z / 45 + Math.random() * 0.3,
        w: Math.random() * Math.PI * 2,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.01,
        a: 0.38 + Math.random() * 0.14,
      }) as Flake;
    };

    resize();
    const flakes: Flake[] = Array.from({ length: mobile ? 18 : 50 }, () => spawn({}, false));

    const draw = (now = 0) => {
      if (frameMs && now && now - last < frameMs) {
        raf = requestAnimationFrame(draw);
        return;
      }
      last = now;
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        if (!reduce) {
          f.y += f.vy * speed;
          f.w += 0.01 * speed;
          f.x += Math.sin(f.w) * 0.35 * speed;
          f.r += f.vr * speed;
          if (f.y > H + f.z) spawn(f, true);
        }
        ctx.save();
        ctx.globalAlpha = f.a;
        ctx.translate(f.x, f.y);
        ctx.rotate(f.r);
        ctx.drawImage(sprites[f.s], -f.z / 2, -f.z / 2, f.z, f.z);
        ctx.restore();
      }
      if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const onVisible = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) draw();
    };

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisible);
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-[45]"
    />
  );
}
