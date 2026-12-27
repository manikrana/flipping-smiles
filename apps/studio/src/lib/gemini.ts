import { SOURCE_PHOTO_BUN_CHECK, sourcePhotoHairPrompt, type SourcePhotoBun } from "@kitabee/core";
import { GoogleGenerativeAI } from "@google/generative-ai";
import sharp from "sharp";

// Google's image model regularly returns 503 "experiencing high demand"
// (and 429 rate limits) for a few seconds at a time. Without a retry, one
// busy moment silently cost an order its costume sheet (pages then invented
// different pajamas) and skipped the face-refine pass. Every
// generateContent call made through getGemini() now waits and retries these
// transient errors: 2s, 5s, then 10s. Anything else -- 402 out of credits,
// 400 bad request, safety blocks -- still fails immediately.
const TRANSIENT_GEMINI_STATUSES = new Set([429, 500, 502, 503, 504]);
const GEMINI_RETRY_DELAYS_MS = [2000, 5000, 10000];

export function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === "number") return TRANSIENT_GEMINI_STATUSES.has(status);
  const message = err instanceof Error ? err.message : "";
  return /\[(429|500|502|503|504) /.test(message);
}

export async function withGeminiRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!isTransientGeminiError(err) || attempt >= GEMINI_RETRY_DELAYS_MS.length) throw err;
      const delay = GEMINI_RETRY_DELAYS_MS[attempt];
      const status = (err as { status?: unknown }).status ?? "transient error";
      console.warn(`[gemini] busy (${status}), retry ${attempt + 1}/${GEMINI_RETRY_DELAYS_MS.length} in ${delay / 1000}s`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

class RetryingGemini extends GoogleGenerativeAI {
  override getGenerativeModel(...args: Parameters<GoogleGenerativeAI["getGenerativeModel"]>) {
    const model = super.getGenerativeModel(...args);
    const original = model.generateContent.bind(model);
    model.generateContent = ((...callArgs: Parameters<typeof original>) =>
      withGeminiRetry(() => original(...callArgs))) as typeof model.generateContent;
    return model;
  }
}

// Lazy so importing this module doesn't throw at build/import time when
// GOOGLE_GEMINI_API_KEY isn't set (Next collects route data at build time,
// which evaluates this module even though no request is being served then).
let cachedGemini: GoogleGenerativeAI | null = null;
export function getGemini(): GoogleGenerativeAI {
  if (!cachedGemini) {
    const keyName = process.env.GEMINI_USE_NEW_PROJECT === "true"
      ? "GOOGLE_GEMINI_NEW_API_KEY"
      : "GOOGLE_GEMINI_API_KEY";
    const apiKey = process.env[keyName]?.trim();
    if (!apiKey) throw new Error(`${keyName} environment variable is not set`);
    cachedGemini = new RetryingGemini(apiKey);
  }
  return cachedGemini;
}

// Image generation and verification for Studio.
export const NANO_BANANA_2_MODEL = "gemini-3.1-flash-image";

// Cover art settings, shared by generate, edit and the blank order template.
// Without imageSize the model returns ~1K (1376x768), which is stretched more
// than 3x to fill the 4800x2550 cover and prints soft. 4K covers it natively.
export const COVER_IMAGE_CONFIG = { aspectRatio: "16:9", imageSize: "4K" } as const;
// Google's current recommended default text model.
export const GEMINI_TEXT_MODEL = "gemini-3.1-flash";

/**
 * Fetch a URL and return it as a base64-encoded inline data part for Gemini.
 */
export async function urlToInlineData(
  url: string,
  mimeType: string = "image/webp"
): Promise<{ inlineData: { data: string; mimeType: string } }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch image from ${url}: ${res.status}`);
  const buffer = await res.arrayBuffer();
  const data = Buffer.from(buffer).toString("base64");
  return { inlineData: { data, mimeType } };
}

// Inspect the in-memory source photo once. Only an affirmative observation
// can permit a bun in later stages; no photo bytes or model prose are saved.
export async function hasVisibleSourcePhotoBun(photo: Awaited<ReturnType<typeof urlToInlineData>>): Promise<boolean> {
  try {
    const model = getGemini().getGenerativeModel({
      model: NANO_BANANA_2_MODEL,
      generationConfig: { responseModalities: ["TEXT"] } as never,
    });
    const { response } = await model.generateContent([photo, SOURCE_PHOTO_BUN_CHECK]);
    return response.text().trim().toUpperCase() === "VISIBLE";
  } catch {
    return false;
  }
}

export const CHARACTER_SHEET_SYSTEM_PROMPT = `You are an expert character designer for children's storybooks.
Generate a character identity reference turnaround sheet in Pixar 3D animated movie style — vibrant, polished, child-friendly.
The output must be a single wide image containing exactly four equal panels arranged side by side, left to right:
1. FRONT VIEW — character facing directly toward the viewer, arms relaxed at sides
2. LEFT SIDE VIEW — full body in strict side profile, the character's LEFT side toward the viewer, nose pointing toward the LEFT edge of the panel
3. RIGHT SIDE VIEW — full body in strict side profile, the character's RIGHT side toward the viewer, nose pointing toward the RIGHT edge of the panel
Panels 2 and 3 MUST face opposite directions -- they are mirror images of each other, never the same view twice.
4. BACK VIEW — character facing directly away from viewer, full body
Each panel shows the full character on a plain white background with soft even studio lighting.
The character MUST look identical across all four panels — same face, same hair, same skin tone, same proportions.
IMPORTANT: Dress the character in a simple, neutral, but COMPLETE outfit — a plain white or light grey t-shirt, plain trousers, and simple plain white sneakers/shoes. The character must always be wearing shoes — never barefoot, never with bare or undefined feet.
Do NOT invent story costumes or elaborate outfits. This sheet is for face and identity reference only; costumes will be applied per scene separately.
Label each panel with small text at the bottom: FRONT, LEFT, RIGHT, BACK.`;

// Shared fidelity rules for both identity sheets. Measured on real orders: the
// old one-sentence "match the face precisely" produced sheets whose faces
// drifted from the portrait (a rounder, fuller face came back slimmer with
// smaller features, plus hairstyles the portrait never had, e.g. invented
// pigtails in profile) -- and every page fill-in then copies the sheet.
const CHARACTER_FIDELITY_RULES = `FACE FIDELITY -- the whole point of this image:
The face in EVERY panel must be the exact same face as the portrait, not a redesign, not a "cuter" or generic child. Copy these from the portrait exactly: overall face shape and width, jaw and chin shape, cheek fullness, forehead height, eye shape/size/spacing/color, eyebrow shape and thickness, nose shape and size, lip shape and fullness, ear shape and size, skin tone, freckles/marks, and any earrings or glasses. Do not slim the face, shrink the features, enlarge the eyes, or change the age.
ACCESSORIES: glasses, earrings, hair clips/bands and any other accessory visible in the portrait must appear in EVERY panel, including side, three-quarter and back views where they would be visible. They turn with the head: in profile, glasses show the side of the frame and the temple arm running back to the ear; from behind, the temple arms are visible over the ears. Same frame shape, color and thickness in every panel. Never drop an accessory because the angle changed.
HAIR: reproduce the visible hairstyle, color, length, texture and parting exactly. For areas the portrait cannot show (sides, back), continue the visible hair naturally at the SAME length, color and texture. NEVER add ponytails, pigtails, buns, braids, clips or bangs that are not visible in the portrait.
STYLE: same 3D render style, lighting and skin rendering as the portrait. Neutral soft studio light, plain white background.`;

/**
 * Given a Pixar-style cartoon portrait, generate the 4-view (front/left/right/back)
 * full-body sheet used for body proportions, pose and outfit. The face is
 * tiny on this sheet (~10% of panel height) -- generateHeadSheetBuffer is the
 * real face reference.
 */
export async function generateCharacterSheetBuffer(cartoonImageUrl: string, photoBun?: SourcePhotoBun): Promise<Buffer> {
  const cartoonData = await urlToInlineData(cartoonImageUrl, "image/png");
  const sheetModel = getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    systemInstruction: CHARACTER_SHEET_SYSTEM_PROMPT,
    generationConfig: { responseModalities: ["IMAGE", "TEXT"], imageConfig: { aspectRatio: "16:9" } } as never,
  });

  const { response } = await sheetModel.generateContent([
    { text: "Identity reference portrait:" },
    cartoonData,
    {
      text: `Generate the four-panel full-body identity sheet (FRONT, LEFT, RIGHT, BACK) of this exact child, side by side, same scale, neutral standing pose. Dress the character in a simple, neutral, but complete outfit -- plain white or light grey t-shirt, plain trousers, and simple plain white sneakers/shoes. No story costumes. The character must be wearing shoes in every panel -- never barefoot. Label panels FRONT, LEFT, RIGHT, BACK.
${CHARACTER_FIDELITY_RULES}
${sourcePhotoHairPrompt(photoBun)}
The head in the FRONT panel must look like a faithful miniature of the portrait's face; do not simplify or genericize it just because it is smaller.`,
    },
  ]);

  return mirrorSideView(extractImageBuffer(response));
}

/**
 * The model often draws the LEFT and RIGHT side views facing the same way.
 * Rather than trust it, keep the generated LEFT view (panel 2) and build the
 * RIGHT view (panel 3) by flipping it horizontally, so the two always face
 * opposite directions. Panels are found from the white gaps between figures;
 * if the sheet doesn't split cleanly into four figures, it's returned
 * untouched rather than risk cutting a figure. Each panel's label (the
 * smaller block of content under the figure) is left in place.
 */
export async function mirrorSideView(sheet: Buffer): Promise<Buffer> {
  try {
    const img = sharp(sheet).removeAlpha();
    const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
    const { width: W, height: H, channels: C } = info;
    const bg = [data[0], data[1], data[2]];
    const isInk = (x: number, y: number) => {
      const i = (y * W + x) * C;
      return Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) > 60;
    };

    // Column runs that contain figure content.
    const colInk = new Array<number>(W).fill(0);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (isInk(x, y)) colInk[x]++;
    const minInk = Math.max(2, Math.round(H * 0.01));
    const minGap = Math.round(W * 0.012);
    const runs: [number, number][] = [];
    for (let x = 0; x < W; x++) {
      if (colInk[x] < minInk) continue;
      const last = runs[runs.length - 1];
      if (last && x - last[1] <= minGap) last[1] = x;
      else runs.push([x, x]);
    }
    const figures = runs.filter(([a, b]) => b - a > W * 0.04);
    if (figures.length !== 4) {
      console.warn(`[sheet-mirror] expected 4 figures, found ${figures.length}; leaving sheet as generated`);
      return sheet;
    }

    // Row runs inside a panel: the tallest run is the figure, the rest are labels.
    const tallestRowRun = ([a, b]: [number, number]): [number, number] => {
      let best: [number, number] = [0, -1];
      let start = -1;
      let lastInk = -1;
      for (let y = 0; y <= H; y++) {
        let ink = false;
        if (y < H) for (let x = a; x <= b && !ink; x++) ink = isInk(x, y);
        if (ink) { if (start < 0) start = y; lastInk = y; }
        else if (start >= 0 && (y === H || y - lastInk > H * 0.02)) {
          if (lastInk - start > best[1] - best[0]) best = [start, lastInk];
          start = -1;
        }
      }
      return best;
    };
    const [la, lb] = figures[1];
    const [ra, rb] = figures[2];
    const [ly0, ly1] = tallestRowRun(figures[1]);
    const [ry0, ry1] = tallestRowRun(figures[2]);
    if (ly1 <= ly0 || ry1 <= ry0) return sheet;

    const fig = await sharp(sheet).removeAlpha()
      .extract({ left: la, top: ly0, width: lb - la + 1, height: ly1 - ly0 + 1 })
      .flop().png().toBuffer();

    // Slot for panel 3: halfway into the gaps on either side of it.
    const slotL = Math.round((lb + ra) / 2) + 1;
    const slotR = Math.round((rb + figures[3][0]) / 2) - 1;
    const figW = lb - la + 1;
    const left = Math.max(slotL, Math.min(slotR - figW + 1, Math.round((ra + rb) / 2 - figW / 2)));
    const eraseTop = Math.min(ly0, ry0);
    const eraseBottom = Math.max(ly1, ry1);
    const blank = await sharp({
      create: { width: slotR - slotL + 1, height: eraseBottom - eraseTop + 1, channels: 3, background: { r: bg[0], g: bg[1], b: bg[2] } },
    }).png().toBuffer();

    return await sharp(sheet).removeAlpha()
      .composite([
        { input: blank, left: slotL, top: eraseTop },
        { input: fig, left, top: ly0 },
      ])
      .png().toBuffer();
  } catch (err) {
    console.warn("[sheet-mirror] failed, leaving sheet as generated:", err);
    return sheet;
  }
}

/**
 * Head turnaround: six large head-and-shoulders views (front, 3/4 left, left
 * profile, back, 3/4 right, right profile). On the full-body sheet the face is
 * too small for the model to copy faithfully, so this is the face reference
 * for every angle -- fill-ins pick the view closest to the scene's pose.
 */
export async function generateHeadSheetBuffer(cartoonImageUrl: string, photoBun?: SourcePhotoBun): Promise<Buffer> {
  const cartoonData = await urlToInlineData(cartoonImageUrl, "image/png");
  const model = getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    generationConfig: { responseModalities: ["IMAGE", "TEXT"], imageConfig: { aspectRatio: "3:2" } } as never,
  });

  const { response } = await model.generateContent([
    { text: "Identity reference portrait of a specific child:" },
    cartoonData,
    {
      text: `Create a HEAD TURNAROUND reference sheet of this exact child: six equal panels in two rows of three, each showing head, neck and shoulders large in frame (the head fills most of each panel), all at identical scale and camera height. Labels under each panel in small clean text.
Row 1: FRONT, 3/4 LEFT, LEFT PROFILE.   Row 2: BACK, 3/4 RIGHT, RIGHT PROFILE.
Directions are fixed: in the "LEFT" panels the child's nose points toward the LEFT edge of the panel (3/4 LEFT turned about 45 degrees, LEFT PROFILE a strict 90-degree side view); in the "RIGHT" panels the nose points toward the RIGHT edge of the panel. The left and right panels must face opposite directions.
The FRONT panel should look like the portrait itself, same expression. Other angles use a relaxed neutral expression.
Wear a plain neutral crew-neck tee (no costume).
${CHARACTER_FIDELITY_RULES}
${sourcePhotoHairPrompt(photoBun)}`,
    },
  ]);

  return extractImageBuffer(response);
}

/**
 * Checks a head turnaround against the avatar it was made from: same child in
 * every panel, every accessory (glasses especially) in every panel where it
 * would be visible, and left/right panels facing opposite ways. Text-only
 * judge call, a fraction of a cent.
 */
export async function judgeHeadSheet(portraitUrl: string, headSheet: Buffer): Promise<{ isMatch: boolean; reason: string }> {
  const model = getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    systemInstruction: "You are a strict character-continuity judge for a children's book. You compare a head-turnaround reference sheet with the portrait it must reproduce.",
    generationConfig: { responseModalities: ["TEXT"] } as never,
  });
  const small = await sharp(headSheet).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
  const result = await model.generateContent([
    await urlToInlineData(portraitUrl, "image/png"),
    "PORTRAIT above: the authoritative likeness of the child, including any glasses or other accessories.",
    { inlineData: { data: small.toString("base64"), mimeType: "image/jpeg" } },
    `HEAD TURNAROUND above: six panels (FRONT, 3/4 LEFT, LEFT PROFILE, BACK, 3/4 RIGHT, RIGHT PROFILE). Check ALL of these and reject if any fails:
1. LIKENESS: every non-back panel is recognizably the same child as the portrait -- same face shape and width, cheek fullness, eye shape and spacing, nose, mouth, skin tone, hair color/length/style. Reject a slimmer, older, younger, cuter or generic face in any panel.
2. ACCESSORIES: if the portrait shows glasses (or earrings, clips, bands), they appear in every panel where they would be visible, with the same frame shape and color; in profile the frame side and arm are visible. A missing accessory in any panel is a fail.
3. DIRECTIONS: the LEFT panels face the left edge and the RIGHT panels face the right edge -- left and right panels must face opposite directions.
Ignore clothing, labels and lighting.

Respond in EXACTLY this format, nothing else:
VERDICT: MATCH or NO_MATCH
REASON: <one short sentence naming the failing panel and check>`,
  ]);
  const text = result.response.text().trim();
  const isMatch = /VERDICT:\s*MATCH/i.test(text) && !/VERDICT:\s*NO_MATCH/i.test(text);
  const reason = text.match(/REASON:\s*(.+)/i)?.[1]?.trim() ?? text;
  return { isMatch, reason };
}

export const HEAD_SHEET_ATTEMPTS = 3; // first try + 2 retries

/**
 * Head turnaround with a quality gate: generate, judge against the avatar,
 * and retry up to twice. Returns the first passing sheet; if none pass, the
 * last one is returned with verified=false (callers keep it rather than
 * having no head views at all). Safety blocks on close-up faces are retried
 * without counting as a quality attempt. onCall lets callers log/bill each
 * Gemini call.
 */
export async function generateCheckedHeadSheet(
  portraitUrl: string,
  photoBun: SourcePhotoBun | undefined,
  onCall?: (kind: "sheet" | "judge") => Promise<void> | void,
): Promise<{ buffer: Buffer; verified: boolean; reason: string; attempts: number }> {
  let last: { buffer: Buffer; reason: string } | null = null;
  for (let attempt = 1; attempt <= HEAD_SHEET_ATTEMPTS; attempt++) {
    let buffer: Buffer | null = null;
    let lastError: unknown;
    for (let safety = 1; safety <= 3 && !buffer; safety++) {
      try {
        buffer = await generateHeadSheetBuffer(portraitUrl, photoBun);
      } catch (err) {
        lastError = err;
        const blocked = err instanceof GeminiNoImageError && err.finishReason === "IMAGE_SAFETY";
        if (!blocked) break;
      }
    }
    if (!buffer) {
      if (last) break;
      throw lastError;
    }
    await onCall?.("sheet");
    let verdict: { isMatch: boolean; reason: string };
    try {
      verdict = await judgeHeadSheet(portraitUrl, buffer);
      await onCall?.("judge");
    } catch (err) {
      console.warn("[head-sheet] judge failed, keeping this sheet unverified:", err);
      return { buffer, verified: false, reason: "judge unavailable", attempts: attempt };
    }
    if (verdict.isMatch) return { buffer, verified: true, reason: verdict.reason, attempts: attempt };
    console.warn(`[head-sheet] attempt ${attempt}/${HEAD_SHEET_ATTEMPTS} failed: ${verdict.reason}`);
    last = { buffer, reason: verdict.reason };
  }
  return { buffer: last!.buffer, verified: false, reason: last!.reason, attempts: HEAD_SHEET_ATTEMPTS };
}

/**
 * Given a character's neutral identity sheet, edit ONLY the clothing across
 * all four panels to a specific, book-defined costume -- reusing the sheet's
 * own reliability (editing one image) instead of re-describing an outfit in
 * text on every independent per-scene fill-in call, which drifts across
 * calls the same way any independent generation does.
 */
export async function generateCostumedSheetBuffer(
  neutralSheetUrl: string,
  costumeDescription: string,
  heroGender: "boy" | "girl",
  // The cartoon portrait this sheet was itself generated from -- the closest
  // thing to ground truth still available (the raw uploaded photo is never
  // persisted, by design, for privacy). Every edit hop after the original
  // cartoonize call has a chance to drift a little from the real child; this
  // gives the model something to double-check the face against instead of
  // only re-deriving it from the sheet it's already editing, so a costume
  // edit can't quietly degrade the face along with it.
  groundTruthPortraitUrl?: string | null,
  photoBun?: SourcePhotoBun,
): Promise<Buffer> {
  const sheetData = await urlToInlineData(neutralSheetUrl, "image/png");
  const portraitData = groundTruthPortraitUrl ? await urlToInlineData(groundTruthPortraitUrl, "image/png") : null;
  const model = getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    systemInstruction: `You are a precise image editor. Your ONLY job is changing the clothing on an existing 4-panel character identity reference sheet -- not general character design, not a new sheet.`,
    generationConfig: { responseModalities: ["IMAGE", "TEXT"] } as never,
  });

  const parts: Parameters<typeof model.generateContent>[0] = [
    { text: "Here is the existing 4-panel identity reference sheet (FRONT, LEFT, RIGHT, BACK) of a specific child, currently in plain neutral clothing:" },
    sheetData,
  ];
  if (portraitData) {
    parts.push(
      { text: "Here is the original portrait this sheet was generated from -- the most faithful likeness reference for this child's actual face. If the sheet's face ever looks even slightly different from this portrait, trust this portrait:" },
      portraitData
    );
  }
  parts.push({
    text: `TASK: re-render the 4-panel sheet -- same face, same hairstyle, same skin tone, same eye shape, same body proportions, same pose in each panel, same 4-panel layout and labels, same plain white background -- but change ONLY the clothing in all four panels to this outfit, adapted naturally for a ${heroGender}: "${costumeDescription}". The outfit must look identical and consistent across all four panels. Do not change anything about the face, hair, or body -- this is a clothing edit only.${portraitData ? " Use the original portrait above to keep the face precisely anchored to the real child while you edit the clothing." : ""}`,
  });

  const hairRule = sourcePhotoHairPrompt(photoBun);
  if (hairRule) parts.push({ text: hairRule });
  const { response } = await model.generateContent(parts);
  return extractImageBuffer(response);
}

/**
 * Thrown when Gemini returns no image. Carries the finish/block reason so
 * callers (and logs) can tell IMAGE_SAFETY blocks and other refusals apart
 * from real errors -- the old bare "No image in Gemini response" hid all of it.
 */
export class GeminiNoImageError extends Error {
  constructor(message: string, readonly finishReason: string) {
    super(message);
    this.name = "GeminiNoImageError";
  }
}

/**
 * Extract the first image from a Gemini response and return it as a Buffer.
 */
export function extractImageBuffer(
  response: Awaited<ReturnType<ReturnType<ReturnType<typeof getGemini>["getGenerativeModel"]>["generateContent"]>>["response"]
): Buffer {
  const candidate = response.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      return Buffer.from(part.inlineData.data, "base64");
    }
  }
  const finishReason = String(candidate?.finishReason ?? response.promptFeedback?.blockReason ?? "UNKNOWN");
  const flagged = (candidate?.safetyRatings ?? [])
    .filter((r) => String(r.probability) !== "NEGLIGIBLE")
    .map((r) => `${r.category}=${r.probability}`);
  const refusalText = parts.map((p) => p.text).filter(Boolean).join(" ").slice(0, 200);
  console.error(
    `[gemini] no image returned: finishReason=${finishReason}` +
    (flagged.length ? ` safety=[${flagged.join(", ")}]` : "") +
    (refusalText ? ` text="${refusalText}"` : "")
  );
  throw new GeminiNoImageError(`No image in Gemini response (finishReason=${finishReason})`, finishReason);
}
