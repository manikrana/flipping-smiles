import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOK_SAMPLES_FOLDER, parseBookSampleName } from "@kitabee/core";
import { resolveStoragePath, signAssets } from "@/lib/supabase/assets";
import { sampleHeroName } from "@/lib/heroNames";
import { personalizeText } from "@/lib/personalize";

export type BookSample = { pageId: string; imageUrl: string; text: string; heroName: string };

const MAX_SAMPLES = 4;

/**
 * Finished pages picked in Studio ("Show on book page"), in story order. A book
 * with none simply shows its cover: the sample pages must never be able to
 * break the page that sells the book.
 */
export async function loadBookSamples(
  supabase: SupabaseClient,
  story: { id: string; sample_hero_name?: string | null },
): Promise<BookSample[]> {
  try {
    const folder = `${BOOK_SAMPLES_FOLDER}/${story.id}`;
    const { data: files } = await supabase.storage.from("assets").list(folder, { limit: 100 });
    const picked = (files ?? []).flatMap((file) => {
      const sample = parseBookSampleName(file.name);
      return sample ? [{ ...sample, path: `${folder}/${file.name}` }] : [];
    });
    if (!picked.length) {
      return process.env.NODE_ENV === "development" ? await mannequinSamples(supabase, story) : [];
    }

    const { data: pages } = await supabase
      .from("story_pages")
      .select("id, page_number, text")
      .eq("story_id", story.id)
      .in("id", picked.map((sample) => sample.pageId))
      .order("page_number", { ascending: true });

    const shown = (pages ?? []).flatMap((page) => {
      const sample = picked.find((candidate) => candidate.pageId === page.id);
      return sample ? [{ ...sample, text: page.text as string }] : [];
    }).slice(0, MAX_SAMPLES);
    const signed = await signAssets(supabase, shown.map((sample) => sample.path));

    return shown.flatMap(({ pageId, gender, path, text }) => {
      const heroName = sampleHeroName(story, gender);
      return signed[path]
        ? [{ pageId, imageUrl: signed[path], heroName, text: personalizeText(text ?? "", heroName, gender) }]
        : [];
    });
  } catch (error) {
    console.error("[book-samples]", (error as Error).message);
    return [];
  }
}

/**
 * Local testing only: the approved scenes with the white figure still in them,
 * so the gallery can be tried without paying for avatar tests. Skips the free
 * preview pages and the ending, like the real samples should.
 */
async function mannequinSamples(
  supabase: SupabaseClient,
  story: { id: string; sample_hero_name?: string | null },
): Promise<BookSample[]> {
  const { data } = await supabase
    .from("story_pages")
    .select("id, text, image_url, preview_eligible")
    .eq("story_id", story.id)
    .order("page_number", { ascending: true });
  const pages = (data ?? []).slice(0, -1)
    .filter((page) => page.image_url && !page.preview_eligible)
    .slice(0, MAX_SAMPLES)
    .map((page) => ({ ...page, path: resolveStoragePath(page.image_url as string) }));
  const signed = await signAssets(supabase, pages.map((page) => page.path));
  const heroName = sampleHeroName(story);
  return pages.flatMap((page) => signed[page.path]
    ? [{ pageId: page.id as string, imageUrl: signed[page.path], heroName, text: personalizeText(page.text ?? "", heroName, "boy") }]
    : []);
}
