# Privacy policy, cookie box and automatic deletion of unused previews

**Why.** Needed before the site opens to everyone. The old policy left out Google Analytics, cookies, Resend, Railway and Gelato, implied the printer gets the child's photo, and gave no time limit for previews.

**What.**
- **Privacy policy** rewritten in plain words. It lists the kinds of companies we use, not their names, except Google Analytics, whose terms require it. It says previews are kept only as long as needed, without a number of days. Keep it true: change it in the same commit as anything that adds a company, a cookie or stored data.
- **Cookie box** (`components/CookieBox.tsx`, `lib/cookieChoice.ts`): opt-out. Analytics is on until the visitor presses Decline, or their browser sends Global Privacy Control or Do Not Track. Decline also stops our own visit counts and removes Google's cookies. "Cookie settings" in the footer reopens it.
- **Google Tag Manager** loads from a component now. It never loads on `/books/*/create`, `/orders/*`, `/track/*` or `/review/*`. Links into those pages do a full page load, because a loaded script would follow in-app navigation. The no-JavaScript version is gone, since those visitors couldn't opt out. Advertising storage is always denied.
- **Our own page views** no longer record order ids.
- **Automatic deletion** (`apps/studio/src/lib/previewCleanup.ts`): previews nobody ordered are deleted 60 days after their last change, with their pictures and the child's character once no order uses it. It also removes picture folders whose order is gone, e.g. books removed from a cart, and upload-limit IP addresses after a day. Paid orders are never touched. At most 50 of each per run, every 6 hours, on the scheduled fulfilment wake-up.

**Settings.** Set `PREVIEW_CLEANUP=on` on Studio once the dry-run list has been checked. Without it the job only logs `[preview-cleanup] Dry run, would delete …`.

**No migration.**

**Undo.** Revert this commit. Deleted previews can't be brought back.
