# Look inside the book before uploading a photo

**Why.** Every book card linked straight to the upload form, so parents were asked for a photo before they knew anything about the book.

**What.**
- **Book cards** open the book page. The book page shows the cover with a "Look inside" button and small versions of up to 4 sample spreads. Either opens a full-screen reader with the exact spreads, text in its printed position, and the price and button in the bottom bar. The spreads use the same component as the customer preview (`components/BookSpread.tsx`). On phones held upright the text is repeated below the spread, because printed text is too small to read there. The page also has, the photo-to-character example, and a button that stays pinned to the bottom on phones.
- **Personalize** asks for name, gender and age first and the photo last. The permission box now comes before the upload, because the photo goes to Gemini as soon as it is framed; `cartoonize` refuses without it.
- **The character** is shown large, and the button reads "Looks great, show me the pages".
- **Same child, another book.** The last character made in a browser is offered again (30-day httpOnly cookie, `lib/savedHero.ts`). "Forget this character" clears it. No photo is stored.
- **Preview** says how many more scenes are in the book, and the order button is pinned on phones.
- **Studio, Pages tab:** "Sample on the book page" copies an avatar test to `book-samples/{storyId}/` in storage. A test made with a child's avatar needs a tick that their parent gave permission. A book with no samples shows only its cover.

**Analytics.** New events: `book_sample_viewed`, `book_cta_clicked` (with `placement`: card, sticky or reader). `order_started` now means someone reached the form from the book page, so its numbers can't be compared with earlier ones.

**No migration.** Test pictures made before this change are still listed, and are treated as a child's avatar.

**Undo.** Revert this commit. Files in `book-samples/` are then ignored.
