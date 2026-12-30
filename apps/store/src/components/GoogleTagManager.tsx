"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { analyticsAllowed, isPrivatePath } from "@/lib/cookieChoice";

// Google Tag Manager container for flippingsmiles.com. GA4 (and any other
// tags) are configured inside GTM, not in this code. Loaded only in
// production builds, so local development doesn't show up as traffic.
//
// Never loaded for visitors who opted out, nor on private pages (the photo,
// the preview, an order). Once loaded it can't be unloaded and also follows
// in-app navigation, so links into private pages become full page loads.
export const GTM_ID = "GTM-NXFMKSXD";
const ENABLED = process.env.NODE_ENV === "production";

type GtmWindow = Window & { dataLayer?: unknown[]; fsGtmLoaded?: boolean };

function loadGtm() {
  const w = window as GtmWindow;
  if (w.fsGtmLoaded) return;
  w.fsGtmLoaded = true;
  const layer = (w.dataLayer ??= []);
  // Google reads consent commands only as an `arguments` object, not an array.
  function gtag(..._args: unknown[]) { layer.push(arguments); } // eslint-disable-line prefer-rest-params, @typescript-eslint/no-unused-vars
  gtag("consent", "default", {
    ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted",
  });
  layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`;
  document.head.appendChild(script);
}

export function GoogleTagManager() {
  const pathname = usePathname();

  useEffect(() => {
    if (!ENABLED) return;
    if (!isPrivatePath(pathname)) {
      if (analyticsAllowed()) loadGtm();
    } else if ((window as GtmWindow).fsGtmLoaded) {
      // Reached without a link click: start the page again without Google.
      window.location.reload();
    }
  }, [pathname]);

  useEffect(() => {
    if (!ENABLED) return;
    const onClick = (event: MouseEvent) => {
      if (!(window as GtmWindow).fsGtmLoaded || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.origin !== location.origin || !isPrivatePath(link.pathname)) return;
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(link.href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
