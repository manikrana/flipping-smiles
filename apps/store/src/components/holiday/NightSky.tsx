// Illustrated snowy night behind the holiday hero: starry sky, moon glow,
// layered hills, snow-tipped pines and a strip of snow along the bottom.
// Pure SVG (no image to load); fills its `position: relative` parent.
// The left side stays darkest so the headline reads clearly.

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const rnd = seeded(7);
const STARS = Array.from({ length: 90 }, () => {
  const x = rnd() * 1440;
  const y = rnd() * 460;
  const r = rnd() < 0.85 ? 0.9 + rnd() * 0.8 : 1.8 + rnd() * 0.8;
  const o = 0.35 + rnd() * 0.5;
  const twinkle = rnd() < 0.3;
  const delay = rnd() * 4;
  return { x, y, r, o, twinkle, delay };
});

function Pine({ x, base, h, fill, snow }: { x: number; base: number; h: number; fill: string; snow: boolean }) {
  const w = h * 0.42;
  const tiers = [0, 1, 2].map((k) => {
    const top = base - h + k * h * 0.26;
    const bot = base - h * 0.18 + k * h * 0.06 - (2 - k) * h * 0.14;
    const ww = w * (0.55 + k * 0.25);
    return { top, bot, ww };
  });
  return (
    <g>
      {tiers.map(({ top, bot, ww }, k) => (
        <g key={k}>
          <path d={`M${x} ${top} L${x + ww / 2} ${bot} L${x - ww / 2} ${bot}Z`} fill={fill} />
          {snow && (
            <path
              d={`M${x} ${top} L${x + ww * 0.16} ${top + (bot - top) * 0.32} Q${x} ${top + (bot - top) * 0.4} ${x - ww * 0.16} ${top + (bot - top) * 0.32}Z`}
              fill="#dfe8f5"
              opacity=".85"
            />
          )}
        </g>
      ))}
      <rect x={x - h * 0.03} y={base - h * 0.2} width={h * 0.06} height={h * 0.2} fill={fill} />
    </g>
  );
}

const NEAR_TREES = [[60, 720, 210], [150, 735, 150], [230, 728, 120], [1240, 712, 200], [1330, 730, 240], [1400, 740, 150], [1150, 738, 110]];
const FAR_TREES = [[330, 640, 70], [380, 648, 54], [1060, 636, 76], [1010, 646, 56], [960, 650, 44]];

export function NightSky() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 820"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 w-full h-full pointer-events-none"
    >
      <defs>
        <linearGradient id="fsSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#091127" />
          <stop offset=".55" stopColor="#14224a" />
          <stop offset="1" stopColor="#25386b" />
        </linearGradient>
        <radialGradient id="fsMoonGlow" cx="0.49" cy="0.24" r="0.32">
          <stop offset="0" stopColor="#ffe9b8" stopOpacity=".55" />
          <stop offset=".35" stopColor="#9fb6ff" stopOpacity=".16" />
          <stop offset="1" stopColor="#9fb6ff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fsGround" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef3fb" />
          <stop offset="1" stopColor="#c3d1e8" />
        </linearGradient>
        <radialGradient id="fsWarm" cx="0.5" cy="1" r="0.6">
          <stop offset="0" stopColor="#ffb867" stopOpacity=".18" />
          <stop offset="1" stopColor="#ffb867" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="820" fill="url(#fsSky)" />
      <rect width="1440" height="820" fill="url(#fsMoonGlow)" />
      {STARS.map((s, i) => (
        <circle
          key={i}
          cx={s.x.toFixed(0)}
          cy={s.y.toFixed(0)}
          r={s.r.toFixed(1)}
          fill="#fff"
          opacity={s.o.toFixed(2)}
          className={s.twinkle ? "fs-star" : undefined}
          style={s.twinkle ? { animationDelay: `-${s.delay.toFixed(1)}s` } : undefined}
        />
      ))}
      <circle cx="706" cy="196" r="30" fill="#fff4d6" opacity=".9" />
      <path d="M0 630 C 200 570 420 620 640 590 S 1040 550 1200 590 S 1380 610 1440 590 V820 H0Z" fill="#1b2d5a" />
      {FAR_TREES.map(([x, b, h], i) => (
        <Pine key={i} x={x} base={b} h={h} fill="#16264a" snow={false} />
      ))}
      <path d="M0 700 C 180 660 380 700 560 680 S 900 650 1100 690 S 1350 700 1440 680 V820 H0Z" fill="#2a3f74" opacity=".9" />
      {NEAR_TREES.map(([x, b, h], i) => (
        <Pine key={i} x={x} base={b} h={h} fill="#0c1730" snow />
      ))}
      <path d="M0 772 C 140 754 300 778 470 766 S 800 748 980 768 S 1290 778 1440 760 V820 H0Z" fill="url(#fsGround)" />
      <rect width="1440" height="820" fill="url(#fsWarm)" />
    </svg>
  );
}
