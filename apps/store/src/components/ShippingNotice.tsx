// Site-wide notice pinned to the very top. While it's showing, <body> gets the
// `has-notice` class and globals.css shifts the fixed nav, the page content
// and the sticky sub-headers down by --notice-h so nothing is covered.
//
// Shown until NOTICE_UNTIL (Pacific time), then it disappears on its own --
// no cleanup deploy needed after the holidays.
export const NOTICE_TEXT = "🎄 Books ordered today arrive after Christmas — a perfect New Year surprise.";
const NOTICE_UNTIL = "2026-12-26T00:00:00-08:00";

export function noticeActive(now = new Date()): boolean {
  return now.getTime() < new Date(NOTICE_UNTIL).getTime();
}

export function ShippingNotice() {
  return (
    <div
      role="status"
      className="fixed top-0 inset-x-0 z-[60] h-[var(--notice-h)] flex items-center justify-center px-4 bg-[#F6C453] text-[#1A1A1A] text-center text-[13px] sm:text-sm font-semibold leading-tight"
    >
      {NOTICE_TEXT}
    </div>
  );
}
