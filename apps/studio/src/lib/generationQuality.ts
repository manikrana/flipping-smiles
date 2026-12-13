import type { SourcePhotoBun } from "@kitabee/core";
import sharp from "sharp";
import { getGemini, NANO_BANANA_2_MODEL, urlToInlineData } from "@/lib/gemini";

const HEAD_ANGLES = ["front", "three-quarter-left", "left-profile", "back", "three-quarter-right", "right-profile"] as const;
export type HeadAngle = (typeof HEAD_ANGLES)[number];
type Box = [top: number, left: number, bottom: number, right: number];
const HAIR_FEATURES = ["raisedTopBun", "looseAtJaw", "looseBesideEar"] as const;
const HAIR_FEATURE_NAMES = ["Raised top bun", "Loose hair at the jaw or neck", "Loose hair beside a visible ear"];
type HairFeature = (typeof HAIR_FEATURES)[number];
export type HairShape = Record<HairFeature, "present" | "absent" | "unclear">;

type HeadSelection = {
  angle: HeadAngle;
  reference: Buffer;
  hairContext: Buffer | null;
  sceneHeadBox: Box | null;
};
export const QUALITY_PROMPT_VERSION = "source-photo-bun-v3";
export const HAIR_CONSTRAINTS = "Match the reference hair silhouette, part, length and texture. Preserve where hair is swept back or loose around each ear, whether it reaches the jaw or neck, and any visible ties. Use the reference for visible hair placement and accessories.";

export function generationQualityEnabled() {
  return process.env.ORDER_GENERATION_QUALITY === "on";
}

function visionModel() {
  return getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    generationConfig: { responseModalities: ["TEXT"] } as never,
  });
}

function readObject(reply: string): Record<string, unknown> {
  try {
    const object: unknown = JSON.parse(reply.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
    return object && typeof object === "object" && !Array.isArray(object) ? object as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function readAngle(value: unknown) {
  return HEAD_ANGLES.find((angle) => angle === value) ?? null;
}

function readBox(value: unknown): Box | null {
  if (!Array.isArray(value) || value.length !== 4 ||
      !value.every((point) => Number.isInteger(point) && point >= 0 && point <= 1000)) return null;
  const [top, left, bottom, right] = value;
  const height = bottom - top;
  const width = right - left;
  return height >= 12 && width >= 12 && height * width <= 220_000 ? [top, left, bottom, right] : null;
}

const HAIR_SHAPE_INSTRUCTIONS = "For hairShape, classify these concrete features using only what is visible in the requested subject. raisedTopBun means a distinct rounded knot sticking up above the crown, with a visible base attaching it to the scalp. A smooth rounded head, full hair at the back, a low tie, or swept-back hair by itself is absent. looseAtJaw means loose side sections reaching the jaw or neck. looseBesideEar means a visible loose section beside or in front of an exposed ear; hair swept back against the scalp is absent. For each key use present, absent, or unclear if you genuinely cannot see the relevant area.";

function readHairShape(value: unknown): HairShape {
  const shape = value as Partial<HairShape> | null;
  const state = (key: HairFeature) => shape?.[key] === "present" || shape?.[key] === "absent" ? shape[key] : "unclear";
  return { raisedTopBun: state("raisedTopBun"), looseAtJaw: state("looseAtJaw"), looseBesideEar: state("looseBesideEar") };
}

export function describeReferenceHair(shape: HairShape) {
  return HAIR_FEATURES.map((feature, index) => `${HAIR_FEATURE_NAMES[index]}: ${shape[feature]}`).join(". ");
}

async function cropHead(image: Buffer, box: Box, padding: number) {
  const { width = 0, height = 0 } = await sharp(image).metadata();
  if (!width || !height) return null;
  const [y1, x1, y2, x2] = box;
  const xPad = (x2 - x1) * padding;
  const yPad = (y2 - y1) * padding;
  const left = Math.max(0, Math.floor(width * (x1 - xPad) / 1000));
  const top = Math.max(0, Math.floor(height * (y1 - yPad) / 1000));
  const right = Math.min(width, Math.ceil(width * (x2 + xPad) / 1000));
  const bottom = Math.min(height, Math.ceil(height * (y2 + yPad) / 1000));
  return sharp(image).extract({ left, top, width: right - left, height: bottom - top })
    .resize({ width: 900, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
}

function webpPart(buffer: Buffer) {
  return { inlineData: { data: buffer.toString("base64"), mimeType: "image/webp" } };
}

export async function selectHeadReference(sceneUrl: string, sheet: Awaited<ReturnType<typeof urlToInlineData>>): Promise<HeadSelection | null> {
  const result = await visionModel().generateContent([
    await urlToInlineData(sceneUrl),
    sheet,
    `Find the blank white hero's head in the first image. In the second image, choose the actual head whose visible angle most closely matches it. Sheets can have different rows, widths, spacing, labels and numbers of panels. Work from visible head positions. For the chosen head return a tight box around its complete hair, ears and chin, excluding neighboring heads and labels. Also find a different side or back head that shows how hair sits around the ears and neck. Use null if this second view is unavailable. Return a tight box around the silhouette head from the first image as well. Each box uses [top,left,bottom,right] integers from 0 to 1000 relative to its OWN full image. Return only JSON {"angle": "${HEAD_ANGLES.join("|")}|unknown", "referenceBox": [t,l,b,r] or null, "hairContextBox": [t,l,b,r] or null, "sceneHeadBox": [t,l,b,r] or null}.`,
  ]);
  const reply = readObject(result.response.text());
  const angle = readAngle(reply.angle);
  const box = readBox(reply.referenceBox);
  if (!angle || !box) return null;
  const sheetBuffer = Buffer.from(sheet.inlineData.data, "base64");
  const candidateContext = readBox(reply.hairContextBox);
  const contextBox = candidateContext && (
    candidateContext[2] <= box[0] || box[2] <= candidateContext[0] ||
    candidateContext[3] <= box[1] || box[3] <= candidateContext[1]
  ) ? candidateContext : null;
  const [reference, hairContext] = await Promise.all([
    cropHead(sheetBuffer, box, 0.045),
    contextBox ? cropHead(sheetBuffer, contextBox, 0.045) : null,
  ]);
  return reference ? { angle, reference, hairContext, sceneHeadBox: readBox(reply.sceneHeadBox) } : null;
}

export async function inspectReferenceHair(selection: HeadSelection): Promise<HairShape> {
  const { response } = await visionModel().generateContent([
    webpPart(selection.reference),
    "PRIMARY REFERENCE above: describe its visible hairstyle and silhouette.",
    ...(selection.hairContext ? [webpPart(selection.hairContext), "SECOND REFERENCE above: another view of the same hair."] : []),
    `Classify the HAIR IN THESE REFERENCES ONLY. ${HAIR_SHAPE_INSTRUCTIONS} In particular, look for a distinct knot sticking ABOVE the highest line where hair covers the skull. Ignore a small gathered bump behind the head and hair curving smoothly over the skull. If all you can see is the ordinary rounded outline of the head or swept-back hair, answer absent. Return one JSON object with keys raisedTopBun, looseAtJaw, looseBesideEar.`,
  ]);
  return readHairShape(readObject(response.text()));
}

const HAIR_REGIONS = ["crown", "imageLeftEar", "imageRightEar", "jawAndNape"] as const;
const HAIR_REGION_NAMES = ["Crown", "Image-left ear", "Image-right ear", "Jaw and nape"];
type Verdict = { result: "pass" | "warning" | "mismatch" | "unclear"; reason: string };

export function readHairVerdict(reply: string, referenceShape?: HairShape, photoBun?: SourcePhotoBun): Verdict {
  const report = readObject(reply);
  const sceneShape = readHairShape(report.sceneHairShape);
  const sceneBun = (report.sceneHairShape as { visibleBun?: unknown } | null)?.visibleBun;
  if (photoBun !== undefined && photoBun !== true &&
      (sceneBun === "present" || sceneShape.raisedTopBun === "present")) {
    return { result: "mismatch", reason: "The scene adds a visible hair knot without confirmation from the original photo." };
  }

  const featureChanges = referenceShape ? HAIR_FEATURES.flatMap((feature, index) => {
    const before = referenceShape[feature];
    const after = sceneShape[feature];
    if (before === "unclear" || after === "unclear" || before === after) return [];
    return [{ feature, reason: `${HAIR_FEATURE_NAMES[index]} — reference: ${before}. Scene: ${after}.` }];
  }) : [];
  const crownChange = featureChanges.find((change) => change.feature === "raisedTopBun");
  if (crownChange && (photoBun === undefined || photoBun === true)) {
    return { result: "mismatch", reason: crownChange.reason };
  }
  const regions = HAIR_REGIONS.map((name) => {
    const observation = report[name] as { reference?: unknown; scene?: unknown; comparison?: unknown } | null;
    if (!observation || typeof observation.reference !== "string" || !observation.reference.trim() ||
      typeof observation.scene !== "string" || !observation.scene.trim() ||
      !["match", "minor", "mismatch", "occluded", "unclear"].includes(String(observation.comparison))) return null;
    return { ...observation, reference: observation.reference.trim(), scene: observation.scene.trim() };
  });

  const mismatch = regions.findIndex((region) => region?.comparison === "mismatch");
  if (mismatch >= 0) {
    const region = regions[mismatch]!;
    return { result: "mismatch", reason: `${HAIR_REGION_NAMES[mismatch]} — reference: ${region.reference.replace(/[.!?]+$/, "")}. Scene: ${region.scene.replace(/[.!?]+$/, "")}.` };
  }
  if (photoBun !== undefined && photoBun !== true && sceneBun !== "absent") {
    return { result: "unclear", reason: "The judge could not verify whether a distinct hair knot is visible in the scene." };
  }
  if (referenceShape && (photoBun === undefined || photoBun === true) && (referenceShape.raisedTopBun === "unclear" || sceneShape.raisedTopBun === "unclear")) {
    return { result: "unclear", reason: "The judge could not verify whether the crown gained or lost a raised bun." };
  }
  if (report.viewsComparable !== true || regions.some((region) => !region || region.comparison === "unclear") ||
      regions.filter((region) => region?.comparison === "match" || region?.comparison === "minor").length < 2) {
    return { result: "unclear", reason: "The judge could not verify at least two visible regions or compare the two views reliably." };
  }
  const warnings = [
    ...featureChanges.filter((change) => change.feature !== "raisedTopBun").map((change) => change.reason),
    ...regions.flatMap((region, index) => region?.comparison === "minor"
      ? [`${HAIR_REGION_NAMES[index]} — reference: ${region.reference}. Scene: ${region.scene}.`] : []),
  ];
  if (warnings.length) return { result: "warning", reason: warnings.join(" ") };
  const observations = regions.flatMap((region, index) => region?.comparison === "match"
    ? [`${HAIR_REGION_NAMES[index]} — reference: ${region.reference.replace(/[.!?]+$/, "")}. Scene: ${region.scene.replace(/[.!?]+$/, "")}.`] : []);
  return { result: "pass", reason: observations.join(" ") };
}

export async function judgeHair(scene: Buffer, selection: HeadSelection | null, fallbackUrl: string, fallbackIsTurnaround: boolean, referenceShape?: HairShape, photoBun?: SourcePhotoBun) {
  const sceneImage = await sharp(scene).resize({ width: 2048, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
  const sceneHead = selection?.sceneHeadBox ? await cropHead(scene, selection.sceneHeadBox, 0.65) : null;
  const { response } = await visionModel().generateContent([
    selection ? webpPart(selection.reference) : await urlToInlineData(fallbackUrl),
    `REFERENCE above: ${selection ? `the ${selection.angle} view` : fallbackIsTurnaround ? "the turnaround; choose the visible view nearest the scene" : "the front-facing portrait"}.`,
    ...(selection?.hairContext ? [webpPart(selection.hairContext), "REFERENCE SIDE/BACK above: use this to resolve what the reference visibly does around the ears and nape."] : []),
    webpPart(sceneImage),
    "SCENE above: full generated illustration. Find the main child hero and verify which direction their head is actually facing.",
    ...(sceneHead ? [webpPart(sceneHead), "SCENE DETAIL above: enlargement around the expected hero location. Compare this actual head; use the full scene if the hero is offset from the detail."] : []),
    `Compare the hero's visible hair region by region. In each region describe separately what is actually visible in REFERENCE and SCENE. CROWN: outer silhouette, part, volume, buns or accessories. IMAGE-LEFT and IMAGE-RIGHT EAR separately: is the ear exposed, is the hair tucked or swept back behind the ear, or is there a loose lock falling beside or in front of it? JAW AND NAPE: does visible side hair end at the ear, cheek, jaw, neck or below; is the back swept up, tied or hanging loose? Use minor for everyday styling variation, such as a loose lock, hair tucked on a different side, small movement around the ears, or side hair showing at the jaw or nape with the same overall length and silhouette. Use mismatch only for a materially different hairstyle, such as a new distinct knot, a missing clearly visible tie, a major change in length or volume, or a clearly different fringe or cut. Use occluded only when a feature is physically out of view; an uncertain comparison is unclear. Never infer hidden buns, ties or hair length. Set viewsComparable to false if you cannot compare the visible regions confidently. Independently classify the rendered scene hair using sceneHairShape. ${HAIR_SHAPE_INSTRUCTIONS} Fill sceneHairShape from the SCENE images alone. Also use visibleBun to report any distinct rounded hair knot visible anywhere on the scene hero, even a low or side knot. Use present, absent or unclear. Do not infer a hidden knot. Reply only with JSON containing sceneHairShape (with keys raisedTopBun, looseAtJaw, looseBesideEar, visibleBun), viewsComparable (boolean), headBox (full SCENE coordinates [top,left,bottom,right] from 0 to 1000, or null), and the keys ${HAIR_REGIONS.join(", ")}. Each region must be an object with short strings reference and scene and comparison set to match, minor, mismatch, occluded or unclear.`,
  ]);
  const reply = response.text();
  const box = readBox(readObject(reply).headBox);
  const head = box ? await cropHead(scene, box, 0.065).catch(() => sceneHead) : sceneHead;
  return { ...readHairVerdict(reply, referenceShape, photoBun), head };
}
