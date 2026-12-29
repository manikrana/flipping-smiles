"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { signAsset } from "@/lib/supabase/assets";
import { carryNewPicture } from "@/lib/sharedPicture";

// Same size as a generated spread (generateSpreadScene).
const SPREAD_WIDTH = 5100;
const SPREAD_HEIGHT = 2550;

// Uploads go straight from the browser to storage: a print-size picture is far
// over the 1MB limit for data sent through a server action.
export async function startSpreadUpload(pageId: string): Promise<{ path: string; uploadUrl: string }> {
  const supabase = createServerClient();
  const path = `story-pages/${pageId}/upload-${Date.now()}`;
  const { data, error } = await supabase.storage.from("assets").createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Couldn't start the upload: ${error?.message}`);
  return { path, uploadUrl: data.signedUrl };
}

export async function finishSpreadUpload(storyId: string, pageId: string, uploadPath: string): Promise<string> {
  const supabase = createServerClient();
  if (!uploadPath.startsWith(`story-pages/${pageId}/upload-`)) throw new Error("That upload doesn't belong to this page");
  try {
    const { data, error } = await supabase.storage.from("assets").download(uploadPath);
    if (error || !data) throw new Error("The upload didn't arrive. Please try again.");
    const sharp = (await import("sharp")).default;
    const input = Buffer.from(await data.arrayBuffer());
    let width = 0;
    let height = 0;
    try {
      ({ width = 0, height = 0 } = await sharp(input).metadata());
    } catch { /* not a picture: caught by the size check below */ }
    if (!width || !height) throw new Error("That file isn't a picture. Use a JPG or PNG.");
    const ratio = width / height;
    if (ratio < 1.7 || ratio > 2.1) {
      throw new Error(`This picture is ${width} x ${height}. A spread is one wide picture across both pages, twice as wide as it is tall.`);
    }
    const spread = await sharp(input)
      .resize(SPREAD_WIDTH, SPREAD_HEIGHT, { fit: "fill", kernel: "lanczos3" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 92 })
      .toBuffer();

    const path = `story-pages/${pageId}/spread-${Date.now()}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from("assets")
      .upload(path, spread, { contentType: "image/jpeg", upsert: false });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
    const { data: before } = await supabase.from("story_pages").select("image_url").eq("id", pageId).eq("story_id", storyId).single();
    const { error: updateError } = await supabase
      .from("story_pages")
      .update({ image_url: path, image_url_girl: null, character_count_verified: null })
      .eq("id", pageId)
      .eq("story_id", storyId);
    if (updateError) throw new Error(updateError.message);
    await carryNewPicture(supabase, pageId, before?.image_url ?? null, path);
    revalidatePath(`/stories/${storyId}`);
    return await signAsset(supabase, path);
  } finally {
    await supabase.storage.from("assets").remove([uploadPath]);
  }
}
