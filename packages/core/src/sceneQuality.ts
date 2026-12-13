export const SCENE_DEFECT_STANDARDS = {
  identity: "A clearly different child or a large, obvious change to the face, complexion, or defining features. Allow normal expression, lighting, styling and mild render variation.",
  wardrobe: "A clearly wrong major garment, an outfit swap, or a major story-defining clothing change. Allow small accessories, shoe details, minor pattern differences, shadows and folds.",
  preservation: "Another character is recognizably replaced, removed, added or substantially changed. Allow small differences in lighting, expression, pose and proportions.",
  duplicate: "There are two separate, recognizable instances of the same hero. A similar-looking child, a reflection, a picture, or a partially hidden continuation of one figure is insufficient.",
  anatomy: "A conspicuous physical impossibility such as an extra or detached limb, a duplicate neck, or clearly fused body parts. Trace the limb to its wrist or joint. A natural grip on a prop, hands near one another, overlap, a hidden finger, foreshortening and stylized fingers are acceptable.",
  textZone: "A clearly recognizable face, body or substantial body part intrudes into the reserved text side enough to interfere with reading. Allow a slight crossing at the seam, shadows, effects and props.",
  hair: "A distinct hair knot added without source-photo confirmation, a major change to the haircut, or a clearly visible signature style removed. Allow mild differences around the ears, jaw or neck. Do not infer an unseen knot.",
  repair: "The proposed head patch visibly introduces a detached head, an extra neck or a duplicate collar relative to the image before the edit. Allow normal hairstyle silhouette changes and minor differences in scale or position.",
} as const;

export type SceneDefectKind = keyof typeof SCENE_DEFECT_STANDARDS;
export type DefectBox = [top: number, left: number, bottom: number, right: number];
export type SceneCheck = { pass: boolean; reason: string; warning?: string };

export function readDefectBox(value: unknown): DefectBox | null {
  if (!Array.isArray(value) || value.length !== 4 ||
      !value.every((point) => Number.isInteger(point) && point >= 0 && point <= 1000)) return null;
  const [top, left, bottom, right] = value;
  return bottom - top >= 8 && right - left >= 8 ? [top, left, bottom, right] : null;
}

export function defectEvidenceRequest(kind: SceneDefectKind) {
  return `Block only a clearly visible, severe defect. Standard: ${SCENE_DEFECT_STANDARDS[kind]} If proposing a rejection, give the visible evidence in REASON and add REGION: [top,left,bottom,right] in 0–1000 full-scene coordinates, including enough context to see the entire alleged defect. Give REGION: none if you cannot locate it.`;
}

export function readSceneCheck(reply: string, positive: string, negative: string) {
  const verdict = reply.match(/^\s*VERDICT:\s*([A-Z_]+)\s*$/im)?.[1]?.toUpperCase();
  const reason = reply.match(/^\s*REASON:[ \t]*(.+)$/im)?.[1]?.trim();
  const bounds = reply.match(/^\s*REGION:\s*\[(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\]/im);
  return {
    pass: verdict === positive,
    suspected: verdict === negative && Boolean(reason),
    reason: reason ?? "",
    box: bounds ? readDefectBox(bounds.slice(1).map(Number)) : null,
  };
}

export function confirmationPrompt(kind: SceneDefectKind, allegation: string) {
  return `Independently verify this single reported defect in the generated image. The report may be wrong: ${allegation.slice(0, 300)}\nSevere-defect standard: ${SCENE_DEFECT_STANDARDS[kind]}\nInspect the image itself. Confirm only if you can point to the exact visible evidence for this same severe defect. Do not substitute a different concern. If details are obscured, ambiguous, or only mildly different, prefer UNCLEAR or CLEAR. For hands on objects, trace each wrist to its own hand and look for a gap or natural grip before alleging fusion. Reply using exactly two lines:\nVERDICT: CONFIRMED, CLEAR, or UNCLEAR\nEVIDENCE: <one sentence naming the visible parts and where they are>`;
}

export function readDefectConfirmation(reply: string): SceneCheck {
  const verdict = reply.match(/^\s*VERDICT:\s*([A-Z]+)\s*$/im)?.[1]?.toUpperCase();
  const evidence = reply.match(/^\s*EVIDENCE:[ \t]*(.+)$/im)?.[1]?.trim();
  if (verdict === "CONFIRMED" && evidence) return { pass: false, reason: evidence };
  const reason = evidence ?? "The follow-up did not provide a usable confirmation.";
  return { pass: true, reason, warning: reason };
}
