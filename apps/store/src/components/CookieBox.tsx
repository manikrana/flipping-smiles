"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  OPEN_COOKIE_BOX, analyticsAllowed, browserOptsOut, getCookieChoice, saveCookieChoice,
} from "@/lib/cookieChoice";

/** Asks once; "Cookie settings" in the footer brings it back. */
export function CookieBox() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    // A browser that already said no isn't asked again.
    if (!getCookieChoice() && !browserOptsOut()) setOpen(true);
    const reopen = () => { setReopened(true); setOpen(true); };
    window.addEventListener(OPEN_COOKIE_BOX, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_BOX, reopen);
  }, []);

  if (!open || pathname === "/unlock") return null;

  function choose(choice: "accepted" | "declined") {
    const before = analyticsAllowed();
    saveCookieChoice(choice);
    setOpen(false);
    // Google's script can only be removed, or added, by loading the page again.
    if (before !== (choice === "accepted")) window.location.reload();
  }

  // Phones: sit above the pinned button on the book and preview pages.
  const aboveBar = /^\/books\/[^/]+$|^\/orders\//.test(pathname);
  const status = !reopened ? null
    : getCookieChoice() === "declined" ? "Analytics is off."
    : !getCookieChoice() && browserOptsOut() ? "Your browser asked us not to track you, so analytics is off."
    : "Analytics is on.";
  const button = "flex-1 rounded-xl border-2 border-brand-500 px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-500 hover:text-white transition-colors";

  return (
    <section aria-label="Cookies" role="region"
      className={`fs-cookie-box fixed left-3 right-3 z-50 rounded-2xl border border-ink/15 bg-white p-4 shadow-card sm:right-auto sm:w-96 lg:bottom-5 lg:left-5 ${aboveBar ? "bottom-28" : "bottom-3"}`}>
      {status && <p role="status" className="mb-1 text-sm font-semibold text-ink">{status}</p>}
      <p className="text-sm leading-relaxed text-ink/80">
        We use analytics cookies to see how people use the site. Google Analytics is never on the pages with
        your child&apos;s photo or preview.{" "}
        <Link href="/privacy#cookies" className="underline">Learn more</Link>
      </p>
      <div className="mt-3 flex gap-3">
        <button type="button" onClick={() => choose("declined")} className={button}>Decline</button>
        <button type="button" onClick={() => choose("accepted")} className={button}>OK</button>
      </div>
    </section>
  );
}

export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_BOX))}>
      Cookie settings
    </button>
  );
}
