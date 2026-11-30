// Static holiday decorations (no client JS): Santa hat for the logo, a
// holly sprig, hanging ornaments and a snowdrift edge.

export function SantaHat({ className = "" }: { className?: string }) {
  // Sits on the smiley's head, above both eyes (pompom to the left).
  return (
    <svg
      aria-hidden="true"
      width="34"
      height="29"
      viewBox="0 0 26 22"
      className={`absolute pointer-events-none z-[2] drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)] ${className}`}
      style={{ left: 19, top: -18, transform: "rotate(6deg) scaleX(-1)" }}
    >
      <path d="M3 16 C6 6 14 1 22 6 L19 16 Z" fill="#d93a32" />
      <path d="M8 9 C11 5 15 4 18 5" stroke="#f16a5f" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      <rect x="1" y="14.5" width="20" height="6" rx="3" fill="#fff" />
      <circle cx="22.5" cy="6" r="3.2" fill="#fff" />
    </svg>
  );
}

export function HollySprig({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="64"
      height="48"
      viewBox="0 0 64 48"
      className={`pointer-events-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)] ${className}`}
    >
      <path d="M30 26 C22 14 12 12 4 16 C9 18 9 22 6 25 C11 25 13 28 12 32 C18 28 24 29 30 26Z" fill="#2f7a46" />
      <path d="M30 26 C24 21 14 19 7 21" stroke="#1f5a33" strokeWidth="1" fill="none" />
      <path d="M32 26 C38 13 48 9 58 11 C54 14 55 18 58 21 C53 22 52 25 54 29 C47 26 40 28 32 26Z" fill="#3a8c52" />
      <path d="M32 26 C39 19 48 16 55 16" stroke="#1f5a33" strokeWidth="1" fill="none" />
      <circle cx="28" cy="30" r="5" fill="#d3302a" />
      <circle cx="36" cy="31" r="5" fill="#e0403a" />
      <circle cx="32" cy="24" r="5" fill="#c92a24" />
      <circle cx="26.5" cy="28.5" r="1.4" fill="#fff" opacity=".8" />
      <circle cx="34.5" cy="29.5" r="1.4" fill="#fff" opacity=".8" />
      <circle cx="30.5" cy="22.5" r="1.4" fill="#fff" opacity=".8" />
    </svg>
  );
}

const ORNAMENTS = [
  { side: "left", off: 3, len: 30, r: 13, c: "#d93a32" },
  { side: "left", off: 7, len: 52, r: 10, c: "#e9b23a" },
  { side: "left", off: 10.5, len: 22, r: 9, c: "#2f8a52" },
  { side: "right", off: 4, len: 56, r: 13, c: "#2f8a52" },
  { side: "right", off: 8, len: 26, r: 10, c: "#d93a32" },
  { side: "right", off: 11.5, len: 72, r: 12, c: "#e9b23a" },
] as const;

/** Baubles swinging from the top edge of a `position: relative` section. Hidden on phones. */
export function HangingOrnaments() {
  return (
    <div aria-hidden="true" className="hidden md:block">
      {ORNAMENTS.map((o, i) => {
        const W = o.r * 2 + 4;
        const H = o.len + o.r * 2 + 8;
        const cx = W / 2;
        const cy = o.len + 6 + o.r;
        const hx = cx - o.r * 0.35;
        const hy = cy - o.r * 0.4;
        return (
          <svg
            key={i}
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            className="fs-orn"
            style={{ [o.side]: `${o.off}%`, animationDelay: `${-i * 0.9}s` }}
          >
            <line x1={cx} y1="0" x2={cx} y2={o.len + 2} stroke="rgba(255,255,255,.35)" strokeWidth="1" />
            <rect x={cx - 3.5} y={o.len + 1} width="7" height="6" rx="1" fill="#c9a24a" />
            <circle cx={cx} cy={cy} r={o.r} fill={o.c} />
            <ellipse cx={hx} cy={hy} rx={o.r * 0.28} ry={o.r * 0.18} fill="#fff" opacity=".55" transform={`rotate(-30 ${hx} ${hy})`} />
            <path d={`M${cx - o.r} ${cy} Q${cx} ${cy + o.r * 0.35} ${cx + o.r} ${cy}`} stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" fill="none" />
          </svg>
        );
      })}
    </div>
  );
}

/** A wavy bank of snow along the bottom edge of a `position: relative` section. */
export function SnowDrift() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 60"
      preserveAspectRatio="none"
      className="absolute left-0 -bottom-px w-full h-[46px] pointer-events-none"
    >
      <defs>
        <linearGradient id="fsDrift" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#e2e9f2" />
        </linearGradient>
      </defs>
      <path
        d="M0 34 C90 14 170 30 260 24 S430 6 540 22 S720 36 820 20 S1010 8 1100 24 S1180 30 1200 26 V60 H0Z"
        fill="url(#fsDrift)"
      />
    </svg>
  );
}
