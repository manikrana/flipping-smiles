import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOK_SAMPLES_FOLDER, MAX_BOOK_SAMPLES, parseBookSampleMark, parseBookSampleName } from "@kitabee/core";
import { resolveStoragePath, signAssets } from "@/lib/supabase/assets";
import type { VerticalAlign } from "@/components/BookSpread";

export type BookSample = {
  pageId: string;
  /** The same page starring the sample boy and the sample girl. At least one. */
  images: { boy: string | null; girl: string | null };
  /** Unfilled: still has {{hero_name}} and the pronoun tokens. */
  text: string;
  textBgUrl: string | null; verticalAlign: VerticalAlign;
};
type Story = { id: string };
type PageRow = { id: string; image_url: string | null; text: string | null; text_bg_url: string | null; vertical_align: VerticalAlign | null };
type Picked = { page: PageRow; boy: string | null; girl: string | null };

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

    return await toSamples(supabase, ((pages ?? []) as PageRow[]).flatMap((page): Picked[] => {
      const pathFor = (gender: "boy" | "girl") =>
        pictures.find((picture) => picture.pageId === page.id && picture.gender === gender)?.path ?? null;
      const [boy, girl] = [pathFor("boy"), pathFor("girl")];
      // The white figure stands in for either child.
      const figure = mannequins && page.image_url ? resolveStoragePath(page.image_url) : null;
      return boy || girl || figure ? [{ page, boy: boy ?? figure, girl: girl ?? figure }] : [];
    }).slice(0, MAX_BOOK_SAMPLES));
  } catch (error) {
    console.error("[book-samples]", (error as Error).message);
    return [];
  }
}

async function toSamples(supabase: SupabaseClient, picked: Picked[]): Promise<BookSample[]> {
  const textBg = (page: PageRow) => (page.text_bg_url ? resolveStoragePath(page.text_bg_url) : null);
  const paths = picked.flatMap(({ page, boy, girl }) => [boy, girl, textBg(page)]).filter((path): path is string => !!path);
  const signed = await signAssets(supabase, [...new Set(paths)]);
  const url = (path: string | null) => (path ? signed[path] || null : null);
  return picked.flatMap(({ page, boy, girl }) => {
    const images = { boy: url(boy), girl: url(girl) };
    if (!images.boy && !images.girl) return [];
    return [{
      pageId: page.id,
      images,
      text: page.text ?? "",
      textBgUrl: url(textBg(page)),
      verticalAlign: page.vertical_align ?? "bottom",
    }];
  });
}
