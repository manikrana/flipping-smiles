import { FeaturedBooksRow, featuredThumbCqh, type FeaturedBook } from "./FeaturedBooksRow";

// Shared by every "show the real back cover" preview surface (CoverEditor,
// PreviewPanel, OrderBookPreview) so the back-cover ad content (leading
// text, featured books, QR codes, company name) looks and positions the
// same everywhere, matching the real print layout in lib/layout.ts's
// renderCoverSpread. The back-cover art itself is now fully clean/
// uncluttered (see lib/coverPrompt.ts) -- everything here is a real, precise
// overlay, not baked into the AI art.
//
// Top group: a leading-text pill stacked directly above a blurred panel
// hugging just the featured-books thumbnail row (width fit to content, not a
// fixed fraction of the back cover, so it wraps 2 books as tightly as 4).
// Footer: two QR codes, Instagram bottom-left and website bottom-right --
// each one solid white vertical card (QR on top, label below), not blurred,
// since a QR needs a solid, high-contrast backing to stay scannable -- and
// the company name centered between them, on its own small pill for the
// same legibility reason. The leading text, QR labels, and company name all
// use the story's own cover font (fontFamily), matching the ingrained
// front-cover typography, not a fixed brand font.
//
// Render inside a `position: relative` container with `containerType: "size"`
// set so the cqh units below resolve against that container's own box, not
// the page.

export type BackCoverOverlayProps = {
  featuredBooks: FeaturedBook[];
  websiteQrUrl: string | null;
  instagramQrUrl: string | null;
  companyName: string | null;
  leadingText: string | null;
  fontFamily: string;
  /** True in the editing form, before a real QR image has been rendered server-side -- shows a placeholder box instead of an <img>. */
  qrPlaceholder?: boolean;
};

// Every size below is renderCoverSpread's own fraction of the back panel's
// height (its px = back.height * n%), so keep the two in step.
const CARD_RADIUS = "1.26cqh";

function Pill({ text, sizeCqh, fontFamily }: { text: string; sizeCqh: number; fontFamily: string }) {
  return (
    <span
      className="whitespace-nowrap text-center"
      style={{
        fontFamily, fontSize: `${sizeCqh}cqh`, lineHeight: 1.2, color: "#1c1c1e",
        backgroundColor: "rgba(255,255,255,0.85)", borderRadius: CARD_RADIUS,
        // Print estimates the pill width from the letter count.
        boxSizing: "border-box", width: `${text.length * 0.52 + 1.8}em`, padding: "0.5em 0",
      }}
    >
      {text}
    </span>
  );
}

function QrTile({ url, label, fontFamily, placeholder }: { url: string; label: string; fontFamily: string; placeholder?: boolean }) {
  return (
    <div className="bg-white overflow-hidden flex flex-col items-center" style={{ width: "18.6cqh", borderRadius: CARD_RADIUS }}>
      <div className="flex items-center justify-center" style={{ width: "18.6cqh", height: "18.6cqh", padding: "1.8cqh" }}>
        {placeholder ? (
          <span className="text-gray-400 font-mono" style={{ fontSize: "3.2cqh" }}>QR</span>
        ) : (
          <img src={url} alt={`${label} QR code`} className="w-full h-full" />
        )}
      </div>
      <span className="w-full text-center" style={{ fontFamily, fontSize: "2.4cqh", lineHeight: 1.8, color: "#1c1c1e" }}>
        {label}
      </span>
    </div>
  );
}

export function BackCoverOverlay({ featuredBooks, websiteQrUrl, instagramQrUrl, companyName, leadingText, fontFamily, qrPlaceholder }: BackCoverOverlayProps) {
  const hasQr = !!websiteQrUrl || !!instagramQrUrl;
  const hasTopGroup = featuredBooks.length > 0 || !!leadingText;
  if (!hasTopGroup && !hasQr && !companyName) return null;

  return (
    <>
      {hasTopGroup && (
        <div
          className="absolute top-[22%] left-1/2 flex flex-col items-center"
          style={{ transform: "translateX(-50%)", gap: "2cqh", width: "max-content" }}
        >
          {leadingText && <Pill text={leadingText} sizeCqh={3.2} fontFamily={fontFamily} />}
          {featuredBooks.length > 0 && (
            <div
              style={{
                padding: `4.5cqh ${0.3 * featuredThumbCqh(featuredBooks.length)}cqh`, borderRadius: "2.5cqh",
                backgroundColor: "rgba(255,255,255,0.55)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
              }}
            >
              <FeaturedBooksRow books={featuredBooks} fontFamily={fontFamily} />
            </div>
          )}
        </div>
      )}

      {instagramQrUrl && (
        <div className="absolute" style={{ left: "8cqw", bottom: "8cqw" }}>
          <QrTile url={instagramQrUrl} label="Follow us" fontFamily={fontFamily} placeholder={qrPlaceholder} />
        </div>
      )}
      {companyName && (
        <div className="absolute flex justify-center inset-x-0" style={{ bottom: "8cqw" }}>
          <Pill text={companyName} sizeCqh={2.6} fontFamily={fontFamily} />
        </div>
      )}
      {websiteQrUrl && (
        <div className="absolute" style={{ right: "8cqw", bottom: "8cqw" }}>
          <QrTile url={websiteQrUrl} label="Website" fontFamily={fontFamily} placeholder={qrPlaceholder} />
        </div>
      )}
    </>
  );
}
