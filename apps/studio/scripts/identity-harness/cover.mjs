#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { GoogleGenerativeAI } from "@google/generative-ai";
import sharp from "sharp";

const MODEL = "gemini-3.1-flash-image";
const USAGE =
  "Usage: node scripts/identity-harness/cover.mjs --cover FILE --portrait FILE --crop LEFT,TOP,SIZE --output DIR [--confirm-spend | --patch FILE]";

function inlineImage(buffer) {
  return { inlineData: { data: buffer.toString("base64"), mimeType: "image/png" } };
}

async function generatePatch(crop, portrait) {
  if (!process.env.GOOGLE_GEMINI_API_KEY) {
    try {
      process.loadEnvFile(fileURLToPath(new URL("../../.env.local", import.meta.url)));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const key = process.env.GOOGLE_GEMINI_API_KEY?.trim();
  if (!key) throw new Error("Set GOOGLE_GEMINI_API_KEY for the local harness.");

  const model = new GoogleGenerativeAI(key).getGenerativeModel({
    model: MODEL,
    generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: "1K" } },
  }, { signal: AbortSignal.timeout(120_000) });
  let response;
  try {
    ({ response } = await model.generateContent([
      { text: "Image 1 is the exact cover crop to edit. Keep its framing, coordinates and dimensions." },
      inlineImage(crop),
      { text: "Image 2 is the approved cartoon likeness from the same child in the homepage photo. Use it for identity only." },
      inlineImage(portrait),
      { text: "Return the edited Image 1 crop as a single square illustration. Replace only the existing boy’s head with the specific child in Image 2. Match the pale blue rectangular eyeglasses, side-swept dark brown fringe, brown eyes, face proportions, nose and cheek shape. Fit the new head to the exact position, size, and neck of the old head. Give him a delighted smile in the cover’s original cinematic lighting. Reconstruct the original shelves immediately behind the removed spiky hair. Retain the original plaid pajamas, raised arm, wand, shoulders, robot, shelving, and all other scene elements at their exact coordinates. Keep the crop boundaries and background aligned. Do not add lettering, a frame, or a new backdrop." },
    ]));
  } catch (error) {
    throw new Error(`Gemini cover edit request failed${error.status ? ` (HTTP ${error.status})` : ""}.`);
  }

  const candidate = response.candidates?.[0];
  const image = candidate?.content?.parts?.find((part) => part.inlineData?.mimeType?.startsWith("image/"));
  if (!image?.inlineData.data) {
    throw new Error(`Gemini returned no image (${candidate?.finishReason ?? response.promptFeedback?.blockReason ?? "unknown"}).`);
  }
  return Buffer.from(image.inlineData.data, "base64");
}

async function compositePatch(cover, generatedPatch, crop) {
  const { width, height } = await sharp(generatedPatch).metadata();
  if (!width || width !== height) throw new Error("The edited patch must be square.");

  const size = crop.width;
  const inset = Math.round(size * 0.065);
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect x="${inset}" y="${inset}" width="${size - 2 * inset}" height="${size - 2 * inset}" rx="${inset}" fill="white"/></svg>`,
  );
  const mask = await sharp(maskSvg).blur(Math.max(1, size * 0.02)).png().toBuffer();
  const resized = await sharp(generatedPatch).resize(size, size).png().toBuffer();
  const blended = await sharp(resized).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  return sharp(cover)
    .composite([{ input: blended, left: crop.left, top: crop.top }])
    .webp({ lossless: true })
    .toBuffer();
}

async function main() {
  const { values } = parseArgs({
    options: {
      cover: { type: "string" },
      portrait: { type: "string" },
      crop: { type: "string" },
      output: { type: "string" },
      patch: { type: "string" },
      "confirm-spend": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  if (!values.cover || !values.crop || !values.output || (!values.patch && !values.portrait) ||
      (values.patch && values["confirm-spend"])) throw new Error(USAGE);

  const parts = values.crop.split(",");
  if (parts.length !== 3 || parts.some((part) => !/^\d+$/.test(part))) throw new Error("Use integer crop coordinates LEFT,TOP,SIZE.");
  const [left, top, size] = parts.map(Number);
  const { width, height } = await sharp(values.cover).metadata();
  if (size < 64 || !width || !height || left + size > width || top + size > height) {
    throw new Error("Choose a square crop of at least 64 pixels inside the cover.");
  }
  const crop = { left, top, width: size, height: size };
  const sourceCrop = await sharp(values.cover).extract(crop).png().toBuffer();
  const portrait = values.portrait && await sharp(values.portrait).resize({ width: 1024, withoutEnlargement: true }).png().toBuffer();
  if (!values.patch && !values["confirm-spend"]) {
    console.log("Inputs are valid. Add --confirm-spend to request one image edit from Gemini.");
    return;
  }

  const candidate = values.patch ? values.patch : await generatePatch(sourceCrop, portrait);
  const result = await compositePatch(values.cover, candidate, crop);
  await mkdir(values.output, { recursive: true });
  await writeFile(path.join(values.output, "cover.webp"), result, { flag: "wx" });
  if (!values.patch) await writeFile(path.join(values.output, "generated-patch.png"), await sharp(candidate).png().toBuffer(), { flag: "wx" });

  // Match the Store's right-aligned square cover crop at 1.13x.
  const front = Math.round(Math.min(width, height) / 1.13);
  await sharp(result)
    .extract({ left: width - front, top: Math.floor((height - front) / 2), width: front, height: front })
    .resize({ width: 900, withoutEnlargement: true })
    .png()
    .toFile(path.join(values.output, "front-preview.png"));
  console.log(`Review the front cover at ${path.resolve(values.output, "front-preview.png")}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
