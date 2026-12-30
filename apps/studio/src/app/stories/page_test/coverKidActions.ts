"use server";

import sharp from "sharp";
import { COVER_KIDS_FOLDER } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import { resolveStoragePath, signAsset } from "@/lib/supabase/assets";
import { getGemini, NANO_BANANA_2_MODEL, extractImageBuffer, generateCharacterSheetBuffer, generateCheckedHeadSheet } from "@/lib/gemini";
import { logGeminiCall } from "@/lib/geminiLog";

// The front cover is the right-hand ~47.6% of the wraparound picture (see the
// Store's lib/coverCrop.ts).
const FRONT_COVER_START = 0.524;

/**
 * Makes a reusable avatar of the child painted on this book's cover, so its
 * sample pages star that same child. Not a ready-made character: customers
 * never see it in the Store's picker.
 */
export async function createCoverKid(storyId: string, gender: "boy" | "girl"): Promise<void> {
  const supabase = createServerClient();
  const { data: story } = await supabase.from("stories")
    .select("sample_hero_name, cover_image_url, cover_image_url_girl").eq("id", storyId).single();
  const cover = gender === "girl" ? story?.cover_image_url_girl : story?.cover_image_url;
  if (!story || !cover) throw new Error(`This book has no ${gender} cover yet. Make one under Front Cover first.`);

  const response = await fetch(await signAsset(supabase, resolveStoragePath(cover)));
  if (!response.ok) throw new Error("Couldn't read the cover.");
  const picture = sharp(Buffer.from(await response.arrayBuffer()));
  const { width = 0, height = 0 } = await picture.metadata();
  const left = Math.round(width * FRONT_COVER_START);
  const front = await picture.extract({ left, top: 0, width: width - left, height })
    .resize({ height: 1536, withoutEnlargement: true }).jpeg({ quality: 95 }).toBuffer();

  const log = (callType: Parameters<typeof logGeminiCall>[1]["callType"]) => logGeminiCall(supabase, { callType, storyId });
  const { data: character, error } = await supabase.from("characters").insert({
    source_image_url: null,
    hero_name: story.sample_hero_name?.trim() || "Cover kid",
    generation_status: "processing",
    cartoon_image_url: null,
    sheet_url: null,
    replicate_job_id: null,
    is_default: false,
    default_gender: gender,
  }).select("id").single();
  if (error) throw new Error(error.message);

  const save = async (name: string, image: Buffer) => {
    const path = `${COVER_KIDS_FOLDER}/${storyId}/${name}-${character.id}.png`;
    const { error: uploadError } = await supabase.storage.from("assets").upload(path, image, { contentType: "image/png", upsert: true });
    if (uploadError) throw new Error(uploadError.message);
    return path;
  };

  try {
    const model = getGemini().getGenerativeModel({
      model: NANO_BANANA_2_MODEL,
      generationConfig: { responseModalities: ["IMAGE", "TEXT"], imageConfig: { aspectRatio: "1:1" } } as never,
    });
    const { response: portraitResponse } = await model.generateContent([
      { text: "The front cover of a children's storybook:" },
      { inlineData: { data: front.toString("base64"), mimeType: "image/jpeg" } },
      { text: `Create a head-and-shoulders portrait of the main child on this cover, a ${gender}, exactly as drawn.
Copy the child's face shape, eyes, eyebrows, nose, mouth, ears, skin tone, and hair color, texture, length and style exactly. Same age. Same 3D rendering style. Do not redesign, beautify or age the child.
Face the camera with a warm, friendly smile. Leave out any hat, helmet or prop, and show the full hairstyle.
Plain white background, soft even light. No other characters, objects or text.` },
    ]);
    await log("character_cartoon");
    const cartoonPath = await save("cartoon", extractImageBuffer(portraitResponse));
    const portraitUrl = await signAsset(supabase, cartoonPath);

    const [body, head] = await Promise.all([
      generateCharacterSheetBuffer(portraitUrl).then(async (sheet) => { await log("character_sheet"); return sheet; }),
      generateCheckedHeadSheet(portraitUrl, undefined, (kind) => log(kind === "sheet" ? "character_head_sheet" : "character_head_sheet_judge")),
    ]);
    const [sheetPath, headPath] = await Promise.all([save("sheet", body), save("head-sheet", head.buffer)]);
    const { error: saveError } = await supabase.from("characters").update({
      cartoon_image_url: cartoonPath, sheet_url: sheetPath, head_sheet_url: headPath, generation_status: "done",
    }).eq("id", character.id);
    if (saveError) throw new Error(saveError.message);
  } catch (err) {
    await supabase.from("characters").update({ generation_status: "failed" }).eq("id", character.id);
    throw err;
  }
}
