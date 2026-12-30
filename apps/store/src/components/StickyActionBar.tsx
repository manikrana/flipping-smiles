"use client";

import { useEffect, useState } from "react";

/**
 * Phone-only bar pinned to the bottom, so the main action is always one tap
 * away. Steps aside while the page's own button (`watchId`) is on screen.
 */
export function StickyActionBar({ watchId, children }: { watchId: string; children: React.ReactNode }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const target = document.getElementById(watchId);
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting));
    observer.observe(target);
    return () => observer.disconnect();
  }, [watchId]);

  if (hidden) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-cream/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      {children}
    </div>
  );
}
