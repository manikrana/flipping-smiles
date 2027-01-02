"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/track";

// An order's address opens that family's preview, so its id is never recorded.
const withoutId = (path: string) => path.replace(/^\/(track|orders|review)\/[^/]+/, "/$1/[id]");

export function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    track("page_view", {
      properties: {
        path: withoutId(pathname),
        referrer: /\/(track|orders|review)\//.test(document.referrer) ? undefined : document.referrer || undefined,
      },
    });
  }, [pathname]);

  return null;
}
