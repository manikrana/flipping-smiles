"use client";

import { useState, useTransition } from "react";
import { regenerateCharacterSheets } from "./sheetActions";

// Remakes the body sheet + head views from the current avatar (the avatar
// itself is kept). See sheetActions.ts.
export function RegenerateSheetButton({ orderId, hasSheet }: { orderId: string; hasSheet: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    if (
      !confirm(
        "Regenerate the character sheet and head views from the current avatar?\n\n" +
          "The avatar stays the same. This order's costume sheet is rebuilt on the next page or cover generation. " +
          "Pages already made don't change until you regenerate them. About $0.25–0.50 in Gemini calls (head views are checked and retried up to twice).",
      )
    )
      return;
    setError(null);
    startTransition(async () => {
      const res = await regenerateCharacterSheets(orderId);
      if ("error" in res) setError(res.error);
      else window.location.reload();
    });
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        onClick={handleClick}
        disabled={isPending}
        className="text-xs border border-purple-300 text-purple-700 hover:bg-purple-50 font-semibold px-3 py-1.5 rounded-lg disabled:opacity-60 transition-colors"
      >
        {isPending ? "Regenerating sheet… (about 40s)" : hasSheet ? "↻ Regenerate character sheet" : "✨ Generate character sheet"}
      </button>
      {error && <p className="text-xs text-red-500 max-w-[220px]">{error}</p>}
    </div>
  );
}
