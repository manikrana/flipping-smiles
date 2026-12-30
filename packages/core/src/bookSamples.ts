// Sample pages shown on a book's page in the Store, before anyone uploads a
// photo. Studio copies a finished avatar test here and the Store lists the
// folder, so there is no extra table:
//   book-samples/{storyId}/{pageId}_sample.txt         the page is marked "Sample"
//   book-samples/{storyId}/{pageId}_{boy|girl}.webp    its finished picture
// The Store shows a page once it has both. This is separate from "Preview"
// (story_pages.preview_eligible), which picks the pages made for each child.

export const BOOK_SAMPLES_FOLDER = "book-samples";

/** Most sample pages the Store shows for one book, first ones in story order. */
export const MAX_BOOK_SAMPLES = 4;

export function bookSampleMarkName(pageId: string): string {
  return `${pageId}_sample.txt`;
}

export function parseBookSampleMark(name: string): string | null {
  return /^([0-9a-f-]{36})_sample\.txt$/i.exec(name)?.[1] ?? null;
}

// Avatars made from a book's own cover, so its samples star the same child.
// The folder is what ties such an avatar to its book.
export const COVER_KIDS_FOLDER = "cover-kids";

export type SampleGender = "boy" | "girl";

export function bookSampleName(pageId: string, gender: SampleGender): string {
  return `${pageId}_${gender}.webp`;
}

export function parseBookSampleName(name: string): { pageId: string; gender: SampleGender } | null {
  const match = /^([0-9a-f-]{36})_(boy|girl)\.webp$/i.exec(name);
  return match ? { pageId: match[1], gender: match[2] as SampleGender } : null;
}

/**
 * Avatar test pictures are named {time}-{gender}-{ready|child}.webp. "ready" is
 * a made-up character (ready-made, or from the book's cover); "child" is a real child's avatar, which needs a
 * parent's permission before it can be shown to shoppers. Tests made before
 * this naming are just {time}.webp, and are treated as a real child's.
 */
export function pageTestName(time: number, gender: SampleGender, readyMade: boolean): string {
  return `${time}-${gender}-${readyMade ? "ready" : "child"}.webp`;
}

export function parsePageTestName(name: string): { createdAt: number; gender: SampleGender | null; readyMade: boolean } | null {
  const match = /^(\d+)(?:-(boy|girl)-(ready|child))?\.webp$/.exec(name);
  return match
    ? { createdAt: Number(match[1]), gender: (match[2] as SampleGender | undefined) ?? null, readyMade: match[3] === "ready" }
    : null;
}
