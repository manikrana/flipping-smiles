import { getGelatoBookPagination } from "@kitabee/core";

// Same count buildPageList (lib/pdf.ts) adds before the end page.
export function countStoryBlankPages(
  story: { end_page_image_url: string | null },
  storyPages: { image_url: string | null }[],
  layoutType: string | null,
): number {
  // Print skips a page whose picture isn't made yet; previews show it as an
  // empty slot, so it counts here to keep left and right pages where they'll be.
  return getGelatoBookPagination({ layoutType, storyPageCount: storyPages.length, hasEndPage: !!story.end_page_image_url }).blankPageCount;
}
