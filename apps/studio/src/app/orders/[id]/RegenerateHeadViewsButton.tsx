"use client";

import { useState, useTransition } from "react";
import { regenerateHeadViews } from "./sheetActions";

// Remakes only the 6-panel head turnaround from the current avatar, with a
// likeness + glasses + direction check and up to 2 retries. See sheetActions.ts.
export function RegenerateHeadViewsButton({ orderId, hasHeadViews }: { orderId: string; hasHeadViews: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    if (
      !confirm(
        "Regenerate the head views from the current avatar?\n\n" +
          "Each attempt is checked for likeness, glasses/accessories and left/right direction, with up to 2 retries. " +
          "The avatar and body sheet stay the same. Pages already made don't change until you regenerate them. " +
          "About $0.12 per attempt ($0.12–$0.36).",
      )
    )
      return;
    setError(null);
    startTransition(async () => {
      const res = await regenerateHeadViews(orderId);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      if (!res.verified) {
        alert(`Saved, but the head views still didn't pass the check after 3 tries:\n${res.reason}\n\nTake a look before regenerating pages.`);
      }
      window.location.reload();
    });
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        onClick={handleClick}
        disabled={isPending}
        className="text-xs border border-purple-300 text-purple-700 hover:bg-purple-50 font-semibold px-3 py-1.5 rounded-lg disabled:opacity-60 transition-colors"
      >
        {isPending ? "Regenerating head views… (up to ~1 min)" : hasHeadViews ? "↻ Regenerate head views" : "✨ Generate head views"}
      </button>
      {error && <p className="text-xs text-red-500 max-w-[220px]">{error}</p>}
    </div>
  );
}
