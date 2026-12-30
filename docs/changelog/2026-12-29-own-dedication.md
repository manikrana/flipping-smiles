# A parent's own dedication, $2.99, optional

**Why.** A small, optional extra at the last step that makes the book more personal.

**What.**
- **Checkout** shows a card under each book with its dedication and title pages. A dotted box marks where the parent's words would go. "Write my own" opens a text box with three starter texts, and the page updates while they type. "See both pages" opens it full size. Nothing is added until they press "Add to my book"; paying is blocked while there are unsaved words.
- **Same as print.** The layout numbers for both pages moved from Studio's `lib/printText.ts` to `packages/core/src/frontPages.ts`. Print, Studio's previews and checkout all draw from them. The one change to the layout: text that is mostly capitals now wraps sooner, because it could run off the page.
- **Limits:** 200 characters and 8 printed lines. English and Western European letters only; print silently drops emoji and other scripts, so they are refused with a message.
- **Price** is added on the server in `loadCartOrders`, from the saved words. Promo codes that take off a fixed amount are unchanged.
- **Summary** lists each book, its dedication and any promo code on separate lines, instead of a subtotal.
- **No live blur on the card** (`glass-still`): in Chrome a light strip could appear across its top as the pointer moved.
- **Print** uses the parent's words when there are any, otherwise the story's own dedication. Studio's order page shows them. In the Christmas book that page holds the story's opening lines, so a parent's words replace them.

**Analytics.** `dedication_added` and `dedication_removed`, never the words.

**Migration.** `0083_order_dedication.sql` adds the nullable `orders.dedication_text`. Until it has run, checkout hides the card and works as before.

**Undo.** Revert this commit. Leave the column: orders already paid for still need their words.
