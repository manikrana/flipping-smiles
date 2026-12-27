"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { resolveStoragePath, signAsset, signAssets } from "@/lib/supabase/assets";
import { getGemini, NANO_BANANA_2_MODEL, extractImageBuffer } from "@/lib/gemini";
import { logGeminiCall } from "@/lib/geminiLog";

// Change part of an existing display cover, and go back to an earlier one.
// generateCoverSpread (book/actions.ts) always paints a cover from scratch, so
// one small fix used to reshuffle the whole picture. Every generate and every
// edit is stored as its own timestamped file and nothing is overwritten.

type Gender = "boy" | "girl";
const COVER_WIDTH = 4800;
const COVER_HEIGHT = 2550;

const coverUpdate = (gender: Gender, path: string) =>
  gender === "girl" ? { cover_image_url_girl: path } : { cover_image_url: path };

export type CoverVersion = { path: string; url: string; createdAt: number; current: boolean };

async function currentCoverPath(supabase: ReturnType<typeof createServerClient>, storyId: string, gender: Gender) {
  const { data } = await supabase
    .from("stories")
    .select("cover_image_url, cover_image_url_girl")
    .eq("id", storyId)
    .single();
  const value = gender === "girl" ? data?.cover_image_url_girl : data?.cover_image_url;
  return value ? resolveStoragePath(value) : null;
}

export async function listCoverVersions(storyId: string, gender: Gender): Promise<CoverVersion[]> {
  const supabase = createServerClient();
  const folder = `story-covers/${storyId}`;
  const [{ data: files, error }, current] = await Promise.all([
    supabase.storage.from("assets").list(folder, { limit: 200, search: `cover-${gender}-` }),
    currentCoverPath(supabase, storyId, gender),
  ]);
  if (error) throw new Error(`Couldn't load earlier covers: ${error.message}`);
  const versions = (files ?? [])
    .map((f) => ({ name: f.name, match: f.name.match(new RegExp(`^cover-${gender}-(\\d+)\\.jpg$`)) }))
    .filter((f) => f.match)
    .map((f) => ({ path: `${folder}/${f.name}`, createdAt: Number(f.match![1]) }))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 12);
  const signed = await signAssets(supabase, versions.map((v) => v.path));
  return versions.map((v) => ({ ...v, url: signed[v.path] ?? "", current: v.path === current }));
}

export async function restoreCoverVersion(storyId: string, gender: Gender, path: string): Promise<string> {
  const supabase = createServerClient();
  if (!path.startsWith(`story-covers/${storyId}/cover-${gender}-`)) throw new Error("That cover doesn't belong to this book");
  const url = await signAsset(supabase, path); // throws if the file is gone
  const { error } = await supabase.from("stories").update(coverUpdate(gender, path)).eq("id", storyId);
  if (error) throw new Error(error.message);
  revalidatePath(`/stories/${storyId}`);
  return url;
}

export async function editCover(storyId: string, gender: Gender, instructions: string): Promise<string> {
  const supabase = createServerClient();
  const changes = instructions.trim();
  if (!changes) throw new Error("Describe what to change first");

  const path = await currentCoverPath(supabase, storyId, gender);
  if (!path) throw new Error("There is no cover to edit yet");
  const res = await fetch(await signAsset(supabase, path));
  if (!res.ok) throw new Error("Couldn't load the current cover");

  const sharp = (await import("sharp")).default;
  // Stored covers are stretched from 16:9 to the print shape. Undo that, so the
  // model sees and returns the same shape and nothing gets re-cropped.
  const base = await sharp(Buffer.from(await res.arrayBuffer()))
    .resize(2752, 1548, { fit: "fill", kernel: "lanczos3" })
    .jpeg({ quality: 95 })
    .toBuffer();

  const model = getGemini().getGenerativeModel({
    model: NANO_BANANA_2_MODEL,
    generationConfig: { responseModalities: ["IMAGE", "TEXT"], imageConfig: { aspectRatio: "16:9" } } as never,
  });
  const result = await model.generateContent([
    { inlineData: { data: base.toString("base64"), mimeType: "image/jpeg" } },
    "Edit the picture above. It is the finished wraparound cover art of a children's book.\n\n" +
      `MAKE ONLY THESE CHANGES:\n${changes}\n\n` +
      "KEEP EVERYTHING ELSE EXACTLY AS IT IS: the same framing and camera, the same art style, colors and light, the same background, and the same characters, faces, clothes and objects in the same places and sizes, unless a change above says otherwise. " +
      "Fill any area that becomes free with a natural continuation of what surrounds it. " +
      "Return the whole picture in the same wide shape, edge to edge, with no text, letters, borders or frames added.",
  ]);

  const finalBuffer = await sharp(extractImageBuffer(result.response))
    .resize(COVER_WIDTH, COVER_HEIGHT, { fit: "fill", kernel: "lanczos3" })
    .jpeg({ quality: 92 })
    .toBuffer();

  const storagePath = `story-covers/${storyId}/cover-${gender}-${Date.now()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from("assets")
    .upload(storagePath, finalBuffer, { contentType: "image/jpeg", upsert: false });
  if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
  await logGeminiCall(supabase, { callType: "template_cover_display", storyId });

  const { error } = await supabase.from("stories").update(coverUpdate(gender, storagePath)).eq("id", storyId);
  if (error) throw new Error(error.message);
  revalidatePath(`/stories/${storyId}`);
  return signAsset(supabase, storagePath);
}
