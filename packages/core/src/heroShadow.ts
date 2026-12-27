// Some books paint the hero's own shadow into the approved picture as part of
// the story. The hero is swapped for the ordering child, but the painted shadow
// keeps the template's short hair unless the fill-in is told to update it.
//
// Off for every book unless it is listed here by id. An unlisted book's
// fill-in request must stay exactly as it was, so return null, never "".
const HERO_SHADOW_STORIES: Record<string, { pagePrompt: RegExp }> = {
  // How {{hero_name}} Became a Superhero. Pages 8-14 describe the wall shadow in
  // these words; earlier pages mention shadows and capes only to rule them out.
  "c98e1d6a-450c-40fd-a950-d6f925abd5b6": { pagePrompt: /\bshadow\b[^.]*\bflat and without a face\b/i },
};

export function heroShadowInstruction(scene: {
  storyId?: string | null;
  kind: "page" | "cover";
  /** The page's own picture prompt. */
  scenePrompt?: string | null;
}): string | null {
  const story = scene.storyId ? HERO_SHADOW_STORIES[scene.storyId] : undefined;
  if (!story) return null;
  // Covers never get this: the listed book's cover has no painted shadow, and
  // describing one would invite the model to add it.
  if (scene.kind === "cover" || !story.pagePrompt.test(scene.scenePrompt ?? "")) return null;
  return (
    `ONE EXCEPTION to preserving the scene: THE HERO'S OWN SHADOW. The scene contains one large, flat, soft blue-gray shadow of the hero wearing a superhero cape. ` +
    `It was painted before this child was known, so its head shows a generic short hairstyle. It must read as THIS child's shadow.\n` +
    `- Redraw ONLY the outline of the shadow's head and hair so it matches the hairstyle you give the hero: the same length, volume and shape, including any ponytail, pigtails, braids, bun, curls or long loose hair, seen from the shadow's angle. If the hero's hair is short, keep the shadow's hair short.\n` +
    `- Keep everything else about the shadow exactly as it is: its position, size, pose, cape, soft edges and flat blue-gray color. It stays a plain flat shape with no face, no eyes, no hair color and no clothing detail.\n` +
    `- The cape belongs to the shadow alone. Never put a cape on the hero, and never add a second shadow.\n` +
    `Everything else outside the blank silhouette is still preserved exactly.`
  );
}
