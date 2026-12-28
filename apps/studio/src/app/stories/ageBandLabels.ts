import type { ExtraAgeBand } from "@kitabee/core";

export const AGE_BANDS = ["1-4", "5-8", "9-12"] as const;

export function ageBandButton(bands: ExtraAgeBand[]): string {
  return bands.length ? `⚙ Make ${bands.join(" and ")} version${bands.length > 1 ? "s" : ""}` : "No extra versions needed";
}

export function ageBandHint(bands: ExtraAgeBand[]): string {
  return bands.length
    ? `Resizes the figure for ages ${bands.join(" and ")}, about $${(bands.length * 0.07).toFixed(2)}. The scene itself isn't regenerated.`
    : "This book's ages only need the main picture. Change the age range in Details if that's wrong.";
}
