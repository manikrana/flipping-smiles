// The one action on a book's page, worded the same everywhere it appears.
// Uses the child's name once a parent has typed it.
export function bookCta(name: string): string {
  return `Try it with ${name || "your child"}\u2019s photo`;
}

/** The last sample page has its own. */
export function bookCtaLastPage(name: string): string {
  return `${name || "Your child"}\u2019s turn`;
}

export const BOOK_CTA_NOTE = "Free preview, no card needed";
