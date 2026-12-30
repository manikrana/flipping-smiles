// Sample pages shown on a book's page in the Store, before anyone uploads a
// photo. Studio copies a finished avatar test here and the Store lists the
// folder, so there is no extra table:
//   book-samples/{storyId}/{pageId}_{boy|girl}.webp

export const BOOK_SAMPLES_FOLDER = "book-samples";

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
 * a ready-made character; "child" is a real child's avatar, which needs a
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
