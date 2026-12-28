// A story page can name its own outfit (story_pages.default_character_description,
// "Outfit on this page" in Studio). When it does, that outfit replaces the
// book-level hero costume on that page only.
//
// Pages without one must send exactly the request they always did, so every
// helper here returns null or "" when there is no page outfit.

export function cleanPageOutfit(value: string | null | undefined): string | null {
  return value?.trim().replace(/\s+/g, " ").replace(/[.\s]+$/, "") || null;
}

const HEADWEAR = /\b(hats?|caps?|helmets?|berets?|beanies?|hoods?|toques?|turbans?|crowns?|tiaras?|bonnets?|headbands?|goggles)\b/i;

/** True when the outfit puts something on the head, so hair can be partly hidden. */
export function pageOutfitCoversHair(outfit: string | null | undefined): boolean {
  const worn = (outfit ?? "").replace(/\b(?:no|without(?: an?)?|not wearing(?: an?)?)\s+(?:\w+\s+){0,2}?(?:hats?|caps?|helmets?|headwear|goggles|hoods?)\b/gi, "");
  return HEADWEAR.test(worn);
}

/** Said next to each reference picture, whose clothes must not leak into the page. */
export const PAGE_OUTFIT_REFERENCE_NOTE =
  "ZERO WARDROBE AUTHORITY: ignore every piece of clothing, headwear and accessory visible in this reference (glasses are part of the face, so keep those). The outfit for this page is given in words in the TASK below.";

export function pageOutfitInstruction(outfit: string): string {
  return (
    `PAGE OUTFIT LOCK: dress the child in exactly this outfit: "${outfit}". It is the sole wardrobe authority for this page. Include every garment, colour, shoe, piece of headwear and accessory it names, and add nothing it does not name except plain basics it leaves out. ` +
    `Worn items are part of the hero, so draw them even where they reach slightly past the silhouette's outline: a hat sits on top of the head, and a helmet surrounds it. ` +
    `Keep the whole face clearly visible: tip hats back off the forehead, and make any visor or bubble helmet fully transparent with no tint or reflection over the face.`
  );
}

/** Ends the fill-in request; allows only the worn items to pass the outline. */
export function pageOutfitPreserveException(): string {
  return " The only exception is the small area just outside the silhouette that the page outfit's worn items cover.";
}

export function pageOutfitJudgePrompt(outfit: string): string {
  return (
    `RENDERED SCENE above. The main child hero is meant to be wearing: "${outfit}". Judge only what the hero is wearing. ` +
    `Allow normal pose, perspective, lighting, folds, items hidden by the framing or by objects, and small styling differences. ` +
    `Reject if a clearly named garment, headwear or accessory that should be visible is missing, if a dominant colour is clearly wrong, if a different outfit was used, or if headwear or a visor hides the face. Do not judge face likeness.\n\n` +
    `Respond in EXACTLY this format, nothing else:\nVERDICT: MATCH or NO_MATCH\nREASON: <one short sentence>`
  );
}
