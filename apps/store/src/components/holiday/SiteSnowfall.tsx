"use client";

import { usePathname } from "next/navigation";
import { Snowfall } from "./Snowfall";

// Snow on every page except the steps where parents upload a photo, review
// the preview or pay, where it would only get in the way.
const QUIET = [/^\/books\/[^/]+\/create/, /^\/orders\/[^/]+(\/checkout)?\/?$/, /^\/cart\/?$/];

export function SiteSnowfall() {
  const pathname = usePathname() ?? "/";
  if (QUIET.some((re) => re.test(pathname))) return null;
  return <Snowfall />;
}
