import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOK_SAMPLES_FOLDER, parseBookSampleName } from "@kitabee/core";
import { resolveStoragePath, signAssets } from "@/lib/supabase/assets";
import { sampleHeroName } from "@/lib/heroNames";
import { personalizeText } from "@/lib/personalize";
import type { VerticalAlign } from "@/components/BookSpread";

export type BookSample = {
  pageId: string; imageUrl: string; text: string; heroName: string;
  textBgUrl: string | null; verticalAlign: VerticalAlign;
};
type PageRow = { id: string; text: string | null; text_bg_url: string | null; vertical_align: VerticalAlign | null };
type Picked = { page: PageRow; path: string; gender: "boy" | "girl" };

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
      .select("id, text, text_bg_url, vertical_align")
      .eq("story_id", story.id)
      .in("id", picked.map((sample) => sample.pageId))
      .order("page_number", { ascending: true });

    return await toSamples(supabase, story, ((pages ?? []) as PageRow[]).flatMap((page) => {
      const sample = picked.find((candidate) => candidate.pageId === page.id);
      return sample ? [{ page, path: sample.path, gender: sample.gender }] : [];
    }).slice(0, MAX_SAMPLES));
  } catch (error) {
    console.error("[book-samples]", (error as Error).message);
    return [];
  }
}

async function toSamples(
  supabase: SupabaseClient,
  story: { id: string; sample_hero_name?: string | null },
  picked: Picked[],
): Promise<BookSample[]> {
  const textBg = (page: PageRow) => (page.text_bg_url ? resolveStoragePath(page.text_bg_url) : null);
  const signed = await signAssets(supabase, picked.flatMap(({ page, path }) => [path, textBg(page)]).filter((path): path is string => !!path));
  return picked.flatMap(({ page, path, gender }) => {
    if (!signed[path]) return [];
    const heroName = sampleHeroName(story, gender);
    const background = textBg(page);
    return [{
      pageId: page.id,
      imageUrl: signed[path],
      heroName,
      text: personalizeText(page.text ?? "", heroName, gender),
      textBgUrl: background ? signed[background] || null : null,
      verticalAlign: page.vertical_align ?? "bottom",
    }];
  });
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
    .select("id, text, text_bg_url, vertical_align, image_url, preview_eligible")
    .eq("story_id", story.id)
    .order("page_number", { ascending: true });
  const pages = (data ?? []).slice(0, -1)
    .filter((page) => page.image_url && !page.preview_eligible)
    .slice(0, MAX_SAMPLES);
  return toSamples(supabase, story, pages.map((page) => ({
    page: page as PageRow, path: resolveStoragePath(page.image_url as string), gender: "boy" as const,
  })));
}
