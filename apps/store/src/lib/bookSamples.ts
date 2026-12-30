import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOK_SAMPLES_FOLDER, MAX_BOOK_SAMPLES, parseBookSampleMark, parseBookSampleName } from "@kitabee/core";
import { resolveStoragePath, signAssets } from "@/lib/supabase/assets";
import { sampleHeroName } from "@/lib/heroNames";
import type { VerticalAlign } from "@/components/BookSpread";

export type BookSample = {
  pageId: string; imageUrl: string;
  /** Unfilled: still has {{hero_name}} and the pronoun tokens. */
  text: string;
  /** The child in the picture, named until a parent types their own. */
  heroName: string; gender: "boy" | "girl";
  textBgUrl: string | null; verticalAlign: VerticalAlign;
};
type Story = { id: string; sample_hero_name?: string | null };
type PageRow = { id: string; image_url: string | null; text: string | null; text_bg_url: string | null; vertical_align: VerticalAlign | null };
type Picked = { page: PageRow; path: string; gender: "boy" | "girl" };

/**
 * Pages marked "Sample" in Studio, in story order, once they have a finished
 * picture. Separate from the "Preview" pages made with the customer's child. A
 * book with none simply shows its cover: samples must never be able to break
 * the page that sells the book.
 */
export async function loadBookSamples(supabase: SupabaseClient, story: Story): Promise<BookSample[]> {
  try {
    const folder = `${BOOK_SAMPLES_FOLDER}/${story.id}`;
    const { data: files } = await supabase.storage.from("assets").list(folder, { limit: 200 });
    const names = (files ?? []).map((file) => file.name);
    const marked = names.flatMap((name) => parseBookSampleMark(name) ?? []);
    const pictures = names.flatMap((name) => {
      const picture = parseBookSampleName(name);
      return picture ? [{ ...picture, path: `${folder}/${name}` }] : [];
    });
    // Local testing only: marked pages without a picture yet (or the first few
    // pages, if none are marked) show the white figure, so nothing has to be
    // paid for to try the page out.
    const mannequins = process.env.NODE_ENV === "development";
    if (!marked.length && !mannequins) return [];

    let query = supabase.from("story_pages")
      .select("id, text, text_bg_url, vertical_align, image_url")
      .eq("story_id", story.id)
      .order("page_number", { ascending: true });
    if (marked.length) query = query.in("id", marked);
    const { data: pages } = await query;

    return await toSamples(supabase, story, ((pages ?? []) as PageRow[]).flatMap((page): Picked[] => {
      const picture = pictures.find((candidate) => candidate.pageId === page.id);
      if (picture && marked.length) return [{ page, path: picture.path, gender: picture.gender }];
      return mannequins && page.image_url ? [{ page, path: resolveStoragePath(page.image_url), gender: "boy" }] : [];
    }).slice(0, MAX_BOOK_SAMPLES));
  } catch (error) {
    console.error("[book-samples]", (error as Error).message);
    return [];
  }
}

async function toSamples(
  supabase: SupabaseClient,
  story: Story,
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
      gender,
      text: page.text ?? "",
      textBgUrl: background ? signed[background] || null : null,
      verticalAlign: page.vertical_align ?? "bottom",
    }];
  });
}
