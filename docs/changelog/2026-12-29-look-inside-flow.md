# Look inside the book before uploading a photo

**Why.** Every book card linked straight to the upload form, so parents were asked for a photo before they knew anything about the book.

**What.**
- **Book cards** open the book page. The book page shows the cover with a "Look inside" button and small versions of up to 4 sample spreads. Either opens a full-screen reader with the exact spreads, text in its printed position, and a bottom bar with the price, a line that changes from first page to last, and the button (wording in `lib/bookCta.ts`; the last page has its own). The spreads use the same component as the customer preview (`components/BookSpread.tsx`). On phones held upright the text is repeated below the spread, because printed text is too small to read there. The page also has the photo-to-character example, and a button that stays pinned to the bottom on phones.
- **Name box** on the book page and in the reader. Typing a name changes the cover title, story text, he/she and buttons straight away, and fills in the form on the next page (`components/HeroName.tsx`). The name stays in that browser tab: it is never put in a URL or an analytics event.
- **Boy and girl versions.** Each sample page can hold a picture of each. Tapping "Girl" in the name box swaps the cover (`cover_image_url_girl`) and every sample page together, but only once the girl cover and all of them exist, so a book never mixes two children. Until then the page says the pictures show a sample child.
- **Personalize** asks for name, gender and age first and the photo last. The permission box now comes before the upload, because the photo goes to Gemini as soon as it is framed; `cartoonize` refuses without it.
- **The character** is shown large, and the button reads "Looks great, show me the pages".
- **Same child, another book.** The last character made in a browser is offered again (30-day httpOnly cookie, `lib/savedHero.ts`). "Forget this character" clears it. No photo is stored.
- **Preview** says how many more scenes are in the book, and the order button is pinned on phones.
- **Studio, Pages tab:** a "Sample" button beside "Preview". Sample pages are what every shopper sees on the book page; Preview pages are made with the customer's own child. The store shows up to 4 sample pages, in story order, once each has a picture. Marks and pictures live in `book-samples/{storyId}/` in storage.
- **Same kid as the cover.** "Test with an avatar" has a "Cover kid" tab that makes an avatar from the book's cover (`cover-kids/{storyId}/`, usually about $0.30, once per book), and a "Sharp version for the store" option (4K, about $0.15 a page). A picture touched up elsewhere can replace the test it came from ("Upload a fixed version"). A sample made with a real child's avatar needs a tick that their parent gave permission.
- **Girl cover.** Front Cover, Girl: "Make the girl cover from the boy cover" has a box to describe the child, starts from the boy cover and saves only to `cover_image_url_girl`.
- **Pre-publish checklist** (Publish tab) now needs a boy and a girl cover, and a boy and a girl picture for every page marked "Sample" (at least one page). Books already live stay live.
- **Page shape.** Reference sheets are padded to the scene's 2:1 shape before they go to Gemini. It copies the shape of an input picture and sometimes picked a sheet's (3:2 or 16:9), which stretched the page and paid for a retry. The checks themselves are unchanged.
- **Local development only:** marked pages without a picture show the white mannequin scene.
- `scripts/delete-supabase-orphans.rb` now skips `book-samples`, which the database doesn't reference.

**Analytics.** New events: `book_sample_viewed`, `book_name_entered` (never the name), `book_cta_clicked` (with `placement`: card, sticky, reader or reader_last_page). `order_started` now means someone reached the form from the book page, so its numbers can't be compared with earlier ones.

**No migration.** Test pictures made before this change are still listed, and are treated as a child's avatar.

**Undo.** Revert this commit. Files in `book-samples/` are then ignored.
