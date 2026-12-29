"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { signAsset } from "@/lib/supabase/assets";
import { copyAgeVersions } from "@/lib/sharedPicture";

/**
 * Shows an earlier page's picture on this page too. The picture, its age
 * versions, scene prompt and outfit are copied; this page keeps its own text.
 * No picture is generated, and an order makes the finished picture only once.
 */
export async function showSamePicture(
  storyId: string,
  pageId: string,
  sourcePageId: string,
): Promise<{ url: string; scenePrompt: string; outfit: string | null }> {
  const supabase = createServerClient();
  const { data: rows, error } = await supabase
    .from("story_pages")
    .select("id, page_number, image_url, scene_prompt, default_character_description")
    .eq("story_id", storyId)
    .in("id", [pageId, sourcePageId]);
  if (error) throw new Error(error.message);
  const page = rows?.find((row) => row.id === pageId);
  const source = rows?.find((row) => row.id === sourcePageId);
  if (!page || !source) throw new Error("Page not found");
  if (source.page_number >= page.page_number) throw new Error("Pick a page that comes before this one");
  if (!source.image_url) throw new Error(`Page ${source.page_number} has no picture yet`);

  const { error: updateError } = await supabase
    .from("story_pages")
    .update({
      image_url: source.image_url,
      image_url_girl: null,
      image_approved: false,
      scene_prompt: source.scene_prompt,
      default_character_description: source.default_character_description,
    })
    .eq("id", pageId)
    .eq("story_id", storyId);
  if (updateError) throw new Error(updateError.message);
  await copyAgeVersions(supabase, sourcePageId, [pageId]);

  revalidatePath(`/stories/${storyId}`);
  return {
    url: await signAsset(supabase, source.image_url),
    scenePrompt: source.scene_prompt ?? "",
    outfit: source.default_character_description,
  };
}
