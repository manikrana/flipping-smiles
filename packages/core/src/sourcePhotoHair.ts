// Undefined keeps the existing generation prompts when the feature is off.
// Null is the conservative policy for legacy orders and inconclusive photos.
export type SourcePhotoBun = boolean | null | undefined;

export const SOURCE_PHOTO_BUN_CHECK = "Look only at the child's hair actually visible in the original photo. A bun is a clearly visible, discrete rounded knot of hair, worn high, low, or on either side. Swept-back hair, a naturally rounded crown, and hair hidden behind the head are insufficient evidence. Reply VISIBLE only if you can point to the visible knot itself. If it is hidden, cropped, or ambiguous, reply UNCONFIRMED. Return one word.";

export function sourcePhotoHairPrompt(bun: SourcePhotoBun) {
  if (bun === undefined) return "";
  return bun
    ? "SOURCE PHOTO HAIR RULE: The original photo visibly shows a hair knot. Preserve its visible size, shape and position; carry the visible hair naturally around the head."
    : "SOURCE PHOTO HAIR RULE: Keep a smooth continuous hair outline that follows the head. Preserve the visible part, hairline, texture and sweep by the ears. Continue hidden areas naturally close to the head, without adding rounded protrusions, gathered knots, ties, extra loose side hair, or accessories that lack source evidence.";
}
