import type { BookAges } from "@kitabee/core";
import type { createServerClient } from "@/lib/supabase/server";

/** The book's age range, and whether it was made with separate 1-4 versions. */
export async function getBookAges(supabase: ReturnType<typeof createServerClient>, storyId: string): Promise<BookAges> {
  const [{ data: story, error }, { data: pages, error: pagesError }] = await Promise.all([
    supabase.from("stories").select("age_min, age_max").eq("id", storyId).single(),
    supabase.from("story_pages").select("id").eq("story_id", storyId),
  ]);
  if (error || !story) throw new Error("Story not found");
  if (pagesError) throw new Error(pagesError.message);
  return { age_min: story.age_min, age_max: story.age_max, has_small_versions: await hasSmallVersions(supabase, (pages ?? []).map((page) => page.id)) };
}

export async function hasSmallVersions(supabase: ReturnType<typeof createServerClient>, pageIds: string[]): Promise<boolean> {
  if (!pageIds.length) return false;
  const { data, error } = await supabase
    .from("story_page_age_variants")
    .select("page_id")
    .in("page_id", pageIds)
    .eq("age_band", "1-4")
    .limit(1);
  if (error) throw new Error(error.message);
  return !!data?.length;
}
