import type { createServerClient } from "@/lib/supabase/server";

type Supabase = ReturnType<typeof createServerClient>;

/** Later pages that show this page's picture (see core's sharedPicture.ts). */
async function laterPagesShowing(supabase: Supabase, pageId: string, path: string): Promise<string[]> {
  const { data: page, error } = await supabase.from("story_pages").select("story_id, page_number").eq("id", pageId).single();
  if (error || !page) throw new Error("Page not found");
  const { data, error: pagesError } = await supabase
    .from("story_pages")
    .select("id")
    .eq("story_id", page.story_id)
    .eq("image_url", path)
    .gt("page_number", page.page_number);
  if (pagesError) throw new Error(pagesError.message);
  return (data ?? []).map((row) => row.id);
}

/** After a page gets a new picture, later pages that showed the old one follow it. */
export async function carryNewPicture(supabase: Supabase, pageId: string, oldPath: string | null, newPath: string): Promise<void> {
  if (!oldPath || oldPath === newPath) return;
  const ids = await laterPagesShowing(supabase, pageId, oldPath);
  if (!ids.length) return;
  const { error } = await supabase.from("story_pages").update({ image_url: newPath, image_url_girl: null }).in("id", ids);
  if (error) throw new Error(`The page was saved, but a page with the same picture wasn't updated: ${error.message}`);
}

/** Gives pages the same age versions as the page whose picture they show. */
export async function copyAgeVersions(supabase: Supabase, fromPageId: string, toPageIds: string[]): Promise<void> {
  if (!toPageIds.length) return;
  const { data: versions, error } = await supabase
    .from("story_page_age_variants")
    .select("age_band, image_url")
    .eq("page_id", fromPageId);
  if (error) throw new Error(error.message);
  const { error: deleteError } = await supabase.from("story_page_age_variants").delete().in("page_id", toPageIds);
  if (deleteError) throw new Error(deleteError.message);
  if (!versions?.length) return;
  const { error: insertError } = await supabase.from("story_page_age_variants").insert(
    toPageIds.flatMap((page_id) => versions.map(({ age_band, image_url }) => ({ page_id, age_band, image_url }))) as never,
  );
  if (insertError) throw new Error(insertError.message);
}

export async function carryAgeVersions(supabase: Supabase, pageId: string, path: string): Promise<void> {
  await copyAgeVersions(supabase, pageId, await laterPagesShowing(supabase, pageId, path));
}
