import { DEDICATION_PAGE_BG, FRONT_PAGE_PX, TITLE_PAGE_BG, dedicationPage, titlePage, type FrontPageLayout } from "@kitabee/core";

const pct = (n: number) => `${(n / FRONT_PAGE_PX) * 100}%`;

function PageText({ page }: { page: FrontPageLayout }) {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${FRONT_PAGE_PX} ${FRONT_PAGE_PX}`} role="img" aria-label={page.lines.join(" ")}>
      {/* Print has only the font's regular cut, so the browser must not fake a
          slant; same settings as Studio's PrintText. */}
      <g fill={page.color} textAnchor="middle" fontSize={page.fontSize} fontStyle={page.italic ? "italic" : "normal"}
        style={{ fontFamily: page.fontFamily, fontWeight: 400, fontSynthesis: "none", fontVariantLigatures: "none", letterSpacing: "normal" }}>
        {page.lines.map((line, i) => <text key={i} x={page.x} y={Math.round(page.startY + i * page.lineHeight)}>{line}</text>)}
      </g>
    </svg>
  );
}

type PagesProps = {
  text: string; title: string; fontFamily: string;
  /** Dotted box around the dedication, for a parent who hasn't written one yet. */
  outlined: boolean;
};

function DedicationPage({ text, fontFamily, outlined }: Omit<PagesProps, "title">) {
  const page = dedicationPage(text, fontFamily);
  const boxHeight = Math.max(page.lines.length, 4) * page.lineHeight + FRONT_PAGE_PX * 0.2;
  return (
    <div className="absolute inset-0" style={{ backgroundColor: DEDICATION_PAGE_BG }}>
      <PageText page={page} />
      {outlined && (
        <div className="absolute rounded-lg border-2 border-dashed border-[#a96f20]"
          style={{ left: "7%", right: "7%", top: pct((FRONT_PAGE_PX - boxHeight) / 2), height: pct(boxHeight) }}>
          <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[#8a5613] px-2.5 py-0.5 text-[11px] font-semibold text-white">
            Your words here
          </span>
        </div>
      )}
    </div>
  );
}

/** The book's dedication and title pages, laid out exactly as they print. */
export function DedicationSpread({ title, stacked = false, ...dedication }: PagesProps & {
  /** One page above the other on phones, where side by side is too small to read. */
  stacked?: boolean;
}) {
  const half = `relative aspect-square ${stacked ? "w-full sm:w-1/2" : "w-1/2"}`;
  return (
    <div className={`flex overflow-hidden rounded-lg shadow-card ${stacked ? "flex-col sm:flex-row" : ""}`}>
      <div className={half}><DedicationPage {...dedication} /></div>
      <div className={half} style={{ backgroundColor: TITLE_PAGE_BG }}>
        <PageText page={titlePage(title, dedication.fontFamily)} />
        {/* The fold */}
        <div className={`absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-black/15 to-transparent ${stacked ? "hidden sm:block" : ""}`} />
      </div>
    </div>
  );
}

/** The middle of the dedication page, twice as large: readable while typing. */
export function DedicationCloseUp(props: Omit<PagesProps, "title">) {
  return (
    <div className="relative aspect-[2/1] overflow-hidden rounded-lg shadow-card">
      <div className="absolute inset-x-0 top-1/2 aspect-square -translate-y-1/2"><DedicationPage {...props} /></div>
    </div>
  );
}
