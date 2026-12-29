"use server";

import { createServerClient } from "@/lib/supabase/server";
import { signAsset } from "@/lib/supabase/assets";
import { revalidatePath } from "next/cache";
import { getGemini, NANO_BANANA_2_MODEL, urlToInlineData, extractImageBuffer } from "@/lib/gemini";
import { getStyle, type GenerationStyle } from "@/lib/styles";
import { heroSilhouetteInstructionFor } from "@/lib/heroSilhouette";
import { getBookAges } from "@/lib/bookAges";
import { logGeminiCall } from "@/lib/geminiLog";

type LayoutType = "overlay_bottom" | "split_image_left" | "split_image_right";

interface StoryContext {
  layout_type: LayoutType;
  generation_style: GenerationStyle;
}

async function getStoryContext(storyId: string): Promise<StoryContext> {
  const supabase = createServerClient();
  const { data: story } = await supabase
    .from("stories")
    .select("layout_type, generation_style")
    .eq("id", storyId)
    .single();
  return {
    layout_type: (story?.layout_type ?? "split_image_left") as LayoutType,
    generation_style: (story?.generation_style ?? "pixar-3d") as GenerationStyle,
  };
}

interface PageCharacterInfo {
  description: string;
  reference_urls: string[];
  sheet_url: string | null;
}

async function getPageCharacterInfo(pageId: string): Promise<PageCharacterInfo[]> {
  const supabase = createServerClient();

  type PageCastWithChar = {
    cast_characters: {
      description: string;
      sheet_url: string | null;
      id: string;
    } | null;
  };
  const { data } = await supabase
    .from("page_cast")
    .select("cast_characters ( id, description, sheet_url )")
    .eq("page_id", pageId);

  const rows = data as unknown as PageCastWithChar[] | null;
  const chars = (rows ?? []).map((r) => r.cast_characters).filter((c): c is NonNullable<typeof c> => !!c);

  // Fetch references for scene generation.
  return Promise.all(
    chars.map(async (c) => {
      const { data: refs } = await supabase
        .from("cast_character_references")
        .select("image_url")
        .eq("character_id", c.id)
        .order("created_at", { ascending: false })
        .limit(6);
      const supabase2 = createServerClient();
      const sheetPath = c.sheet_url;
      const refPaths = (refs ?? []).map((r) => r.image_url).filter((p): p is string => !!p);
      const [signedSheet, ...signedRefs] = await Promise.all([
        sheetPath ? signAsset(supabase2, sheetPath) : Promise.resolve(null),
        ...refPaths.map((p) => signAsset(supabase2, p)),
      ]);
      return {
        description: c.description,
        sheet_url: signedSheet,
        reference_urls: signedRefs as string[],
      };
    })
  );
}

// ── Gemini scene generation ──────────────────────────────────────────────────

function buildSceneSystemPrompt(
  styleId: GenerationStyle,
  layoutType: LayoutType
): string {
  const style = getStyle(styleId);
  if (layoutType === "split_image_left" || layoutType === "split_image_right") {
    return (
      `You are an expert illustrator for children's storybooks.\n` +
      `Generate a single scene illustration in ${style.sceneStyleInstruction}.\n` +
      `The image must have a 1:1 square aspect ratio (equal width and height).\n` +
      `Fill the entire frame with scene content — characters, environment, and action. There is no text overlay on this image.\n` +
      `Compose the scene dynamically; characters may appear anywhere in the frame.\n` +
      `Follow the scene description precisely for composition, action, and setting.`
    );
  }
  return (
    `You are an expert illustrator for children's storybooks.\n` +
    `Generate a single scene illustration in ${style.sceneStyleInstruction}.\n` +
    `The image must have a 4:3 landscape aspect ratio.\n` +
    `The bottom 30% of the image should be a soft, uncluttered area with minimal detail and gentle lighting — clean space for text overlay.\n` +
    `Do not place characters or busy elements in the lower third.\n` +
    `Follow the scene description precisely for composition, action, and setting.`
  );
}

async function generateScene(
  characters: PageCharacterInfo[],
  scenePrompt: string,
  layoutType: LayoutType,
  generationStyle: GenerationStyle,
  /** A scene from a previous page — used to anchor environment continuity (materials, architecture, lighting) */
  continuityBuffer: Buffer | undefined,
  heroInstruction: string,
): Promise<Buffer> {
  const systemPrompt = buildSceneSystemPrompt(generationStyle, layoutType);

  const model = getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    systemInstruction: systemPrompt,
    generationConfig: {
      // @ts-expect-error responseModalities not yet in types
      responseModalities: ["IMAGE", "TEXT"],
    },
  });

  const parts: Parameters<typeof model.generateContent>[0] = [];

  // No hero reference sheet -- the hero renders as a blank silhouette
  // (heroInstruction below), not a specific-looking child. One
  // scene now serves every order regardless of gender.

  // Character sheet references — up to 6 characters max
  const sheetCharacters = characters.filter((c) => c.sheet_url);
  const nonSheetCharacters = characters.filter((c) => !c.sheet_url && c.reference_urls.length > 0);

  for (const char of sheetCharacters.slice(0, 6)) {
    parts.push(await urlToInlineData(char.sheet_url!));
    parts.push(`Character reference sheet above: ${char.description}`);
  }

  // For non-sheet characters, pass up to 2 reference images each (keeps payload manageable)
  for (const char of nonSheetCharacters.slice(0, 6)) {
    for (const url of char.reference_urls.slice(0, 2)) {
      parts.push(await urlToInlineData(url));
    }
    parts.push(`Character reference images above: ${char.description}`);
  }

  // Continuity reference: anchor shared world elements from a previous scene
  if (continuityBuffer) {
    parts.push({ inlineData: { data: continuityBuffer.toString("base64"), mimeType: "image/webp" } });
    parts.push(
      "━━━ ENVIRONMENT CONTINUITY REFERENCE ━━━\n" +
      "The image above is from an earlier scene in the same story. Use it to maintain visual consistency for shared world elements:\n" +
      "• MATERIALS & SURFACES: stone type, wood grain, fabric texture, metal finish — match exactly\n" +
      "• ARCHITECTURE: building style, structural elements, doorways, columns, bridges — same design language\n" +
      "• LANDSCAPE: terrain type, vegetation style, sky mood, water colour — consistent\n" +
      "• LIGHTING MOOD: time of day, colour temperature, shadow quality — keep consistent unless the scene description specifies otherwise\n" +
      "• COLOUR PALETTE: overall tone and saturation — stay in the same world\n\n" +
      "This is NOT a composition lock — characters, camera angle, and action are defined by the scene description below.\n" +
      "Only the ENVIRONMENT and WORLD MATERIALS must feel like the same place and story."
    );
  }

  // Build the text prompt — include all (non-hero) characters so the model
  // knows every character that should appear in the scene, plus the
  // blank-silhouette hero instruction.
  const allDescriptions = characters.map((c) => c.description).filter(Boolean).join(", ");

  const bottomClearInstruction = (layoutType === "split_image_left" || layoutType === "split_image_right")
    ? ""
    : "Leave the bottom 30% of the image as a clean, uncluttered area.";

  parts.push(
    `Scene: ${scenePrompt.replace(/{{hero_name}}/g, "THE HERO")}\n` +
    (allDescriptions ? `Characters present (other than the hero): ${allDescriptions}\n` : "") +
    `Generate a single children's storybook illustration for this scene. ` +
    `Render the non-hero characters exactly as shown in their reference images above. ` +
    `Keep the art style consistent, vibrant, and in Pixar 3D animated movie style.` +
    (bottomClearInstruction ? ` ${bottomClearInstruction}` : "") +
    `\n\n${heroInstruction}`
  );

  console.log(`[scene/nb] generating — sheetChars=${Math.min(sheetCharacters.length, 6)} nonSheetChars=${Math.min(nonSheetCharacters.length, 6)}`);

  const result = await model.generateContent(parts);
  return extractImageBuffer(result.response);
}

// ── Shared helper: generate + upload one scene buffer ─────────────────────────

async function uploadSceneBuffer(
  supabase: ReturnType<typeof createServerClient>,
  pageId: string,
  buffer: Buffer,
  suffix: string
): Promise<string> {
  const storagePath = `scene-images/${pageId}/${suffix}-${Date.now()}.webp`;
  const { error } = await supabase.storage
    .from("assets")
    .upload(storagePath, buffer, { contentType: "image/webp", upsert: true });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return storagePath;
}

/** Fetch the boy scene image from a continuity reference page. */
async function fetchContinuityBuffer(refPageId: string): Promise<Buffer | undefined> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("story_pages")
    .select("image_url")
    .eq("id", refPageId)
    .single();
  if (!data?.image_url) return undefined;
  try {
    const signedUrl = await signAsset(supabase, data.image_url);
    const res = await fetch(signedUrl);
    return res.ok ? Buffer.from(await res.arrayBuffer()) : undefined;
  } catch { return undefined; }
}

// Renders the hero as a blank silhouette -- one scene now serves every
// order regardless of gender, so there's no gender parameter anymore.
export async function generateSinglePageScene(
  storyId: string,
  pageId: string,
): Promise<string> {
  console.log(`[scene] generateSinglePageScene storyId=${storyId} pageId=${pageId}`);
  const supabase = createServerClient();

  const { data: page, error } = await supabase
    .from("story_pages")
    .select("id, scene_prompt, continuity_reference_page_id")
    .eq("id", pageId)
    .eq("story_id", storyId)
    .single();

  if (error || !page) throw new Error("Page not found");

  const [ctx, characters, continuityBuffer, bookAges] = await Promise.all([
    getStoryContext(storyId),
    getPageCharacterInfo(pageId),
    page.continuity_reference_page_id ? fetchContinuityBuffer(page.continuity_reference_page_id) : undefined,
    getBookAges(supabase, storyId),
  ]);

  const buffer = await generateScene(characters, page.scene_prompt, ctx.layout_type, ctx.generation_style, continuityBuffer, heroSilhouetteInstructionFor(bookAges));
  const imagePath = await uploadSceneBuffer(supabase, pageId, buffer, "scene");
  await logGeminiCall(supabase, { callType: "template_page_base", storyId, pageId });

  // Null out image_url_girl -- existing "girl" previews fall back to
  // image_url_girl ?? image_url, so stale pre-migration content there would
  // silently outlive this regeneration.
  await supabase.from("story_pages").update({ image_url: imagePath, image_url_girl: null }).eq("id", pageId);

  return signAsset(supabase, imagePath);
}

export async function clearPageImages(storyId: string, pageId: string) {
  const supabase = createServerClient();
  const { error } = await supabase
    .from("story_pages")
    .update({ image_url: null, image_url_girl: null, image_approved: false })
    .eq("id", pageId)
    .eq("story_id", storyId);
  if (error) throw new Error(error.message);
  revalidatePath(`/stories/${storyId}`);
}

export async function savePageCharacterDescription(pageId: string, description: string) {
  const supabase = createServerClient();
  const { error } = await supabase
    .from("story_pages")
    .update({ default_character_description: description.trim() || null })
    .eq("id", pageId);
  if (error) throw new Error(error.message);
}
