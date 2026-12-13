import sharp from "sharp";
import type { Part } from "@google/generative-ai";
import { confirmationPrompt, readDefectConfirmation, readSceneCheck, type DefectBox, type SceneCheck, type SceneDefectKind } from "@kitabee/core";
import { getGemini, NANO_BANANA_2_MODEL } from "@/lib/gemini";

type ImagePart = { inlineData: { data: string; mimeType: string } };
type EvidencePart = string | Part;
export type OnDefectVerification = (kind: SceneDefectKind, outcome: "warning" | "confirmed", reason: string) => Promise<void>;

async function makeImagePart(scene: Buffer, box?: DefectBox | null): Promise<ImagePart> {
  let image = sharp(scene);
  if (box) {
    const { width = 0, height = 0 } = await image.metadata();
    const [top, left, bottom, right] = box;
    const x = Math.floor(width * Math.max(0, left - (right - left) * 0.30) / 1000);
    const y = Math.floor(height * Math.max(0, top - (bottom - top) * 0.30) / 1000);
    const xEnd = Math.ceil(width * Math.min(1000, right + (right - left) * 0.30) / 1000);
    const yEnd = Math.ceil(height * Math.min(1000, bottom + (bottom - top) * 0.30) / 1000);
    if (xEnd > x && yEnd > y) image = image.extract({ left: x, top: y, width: xEnd - x, height: yEnd - y });
  }
  const jpeg = await image.resize({ width: box ? 1400 : 2400, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  return { inlineData: { data: jpeg.toString("base64"), mimeType: "image/jpeg" } };
}

export async function verifySceneDefect(options: {
  kind: SceneDefectKind;
  scene: Buffer;
  allegation: string;
  box?: DefectBox | null;
  detail?: Buffer | null;
  references?: EvidencePart[];
  onVerification?: OnDefectVerification;
}): Promise<SceneCheck> {
  const { kind, scene, allegation, box, detail, references = [], onVerification } = options;
  let result: SceneCheck;
  try {
    const closeup = detail ? await makeImagePart(detail) : box ? await makeImagePart(scene, box) : null;
    const model = getGemini().getGenerativeModel({
      model: NANO_BANANA_2_MODEL,
      generationConfig: { responseModalities: ["TEXT"] } as never,
    });
    const { response } = await model.generateContent([
      ...references,
      await makeImagePart(scene),
      "GENERATED IMAGE above.",
      ...(closeup ? [closeup, "ENLARGED DETAIL above, from the same generated image. Use the full image to orient yourself."] : []),
      confirmationPrompt(kind, allegation),
    ]);
    result = readDefectConfirmation(response.text());
  } catch {
    result = { pass: true, reason: "The suspected defect could not be independently verified.", warning: "Verification unavailable" };
  }
  await onVerification?.(kind, result.pass ? "warning" : "confirmed", `Reported: ${allegation} Verification: ${result.reason}`);
  return result;
}

export async function decideSceneCheck(options: {
  reply: string | (() => Promise<string>);
  kind: SceneDefectKind;
  positive: string;
  negative: string;
  scene: Buffer;
  references?: EvidencePart[];
  onVerification?: OnDefectVerification;
}): Promise<SceneCheck> {
  const reply = typeof options.reply === "function" ? await options.reply().catch(() => "") : options.reply;
  const initial = readSceneCheck(reply, options.positive, options.negative);
  if (initial.pass) return { pass: true, reason: initial.reason };
  if (!initial.suspected) {
    return { pass: true, reason: "The first check did not identify a specific defect.", warning: "No actionable evidence" };
  }
  return verifySceneDefect({ ...options, allegation: initial.reason, box: initial.box });
}
