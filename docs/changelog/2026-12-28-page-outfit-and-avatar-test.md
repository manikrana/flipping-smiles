# Per-page outfits, and testing a page with an existing avatar

**Why.** The hero's costume could only be set for the whole book (Details tab). The Pages tab had an "Override hero description" box, but nothing read it when an order was generated, and it always reopened blank. A book where the hero changes clothes on every page wasn't possible, and the only way to see a page with a real child was a full order.

**What.**
- **Outfit on this page** (Pages tab) replaces the old box. It uses the same column, `story_pages.default_character_description`, so there is no migration. When filled in, it replaces the book costume on that page, in the store's preview and in Studio's full generation. When blank, the request is exactly what it was before.
- A page outfit is sent as words, not as a costume sheet, so it adds no image cost per order. A text judge checks it (`judgePageOutfit`, logged as `order_wardrobe_judge_page`).
- If the outfit includes headwear, hair it hides no longer holds the page for review, and the head redraw is skipped because it could remove the hat. Visible hair that is wrong still fails.
- **Test with an avatar** (Pages tab) fills the page's white figure with a finished avatar. One attempt at 1K, about $0.07, logged as `page_test_fillin`. Pictures are saved under `page-tests/` in storage. Orders and the approved scene are never touched.

**Not covered.** The cover still uses the book costume. A test skips the retries, face touch-up and print-size output of a real order, so a real page can only get more checks than its test.

**Undo.** Revert this commit. Outfit text stays in the column, where the older code ignores it.
