"use client";

// Whether this visitor allows analytics. Opt-out: on until they say no, or
// until their browser says it for them (Global Privacy Control / Do Not Track).
// An explicit answer on our own box always wins over the browser's setting.
const COOKIE = "flippingsmiles_cookies";
const SIX_MONTHS = 60 * 60 * 24 * 182;
export const OPEN_COOKIE_BOX = "flippingsmiles:cookie-box";

export type CookieChoice = "accepted" | "declined" | null;

export function getCookieChoice(): CookieChoice {
  const value = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`))?.[1];
  return value === "accepted" || value === "declined" ? value : null;
}

/** The browser itself asks sites not to track. */
export function browserOptsOut(): boolean {
  return (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true || navigator.doNotTrack === "1";
}

export function analyticsAllowed(): boolean {
  const choice = getCookieChoice();
  return choice ? choice === "accepted" : !browserOptsOut();
}

export function saveCookieChoice(choice: "accepted" | "declined") {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${choice}; Path=/; Max-Age=${SIX_MONTHS}; SameSite=Lax${secure}`;
  if (choice === "accepted") return;
  // Google Analytics' own cookies, on this host and the bare domain.
  const domains = ["", `; Domain=${location.hostname}`, `; Domain=.${location.hostname.replace(/^www\./, "")}`];
  for (const pair of document.cookie.split("; ")) {
    const name = pair.split("=")[0];
    if (!/^_g(a|id|at)/.test(name)) continue;
    for (const domain of domains) document.cookie = `${name}=; Path=/; Max-Age=0${domain}`;
  }
}

/**
 * Pages about one family's child or order: the photo and preview, and links
 * whose address alone opens an order. Google Analytics never runs on these.
 */
export function isPrivatePath(pathname: string): boolean {
  return /^\/books\/[^/]+\/create(\/|$)|^\/orders\/|^\/(track|review)\/[^/]/.test(pathname);
}
