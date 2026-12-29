# Same picture on two pages

**Why.** The careers book opens and closes in the same bedroom. An order painted the child into each page separately, so an identical picture cost two fill-ins and could show two slightly different children.

**What.**
- **Same picture as page** (Pages tab, spread layouts, under "Upload a picture") shows an earlier page's picture on this page. It copies the picture, its age versions, the scene prompt and the outfit. The page keeps its own text and needs its own approval.
- An order makes the finished picture once and uses it on both pages. It saves the second page's fill-in and its checks.
- Only a finished picture that passed its checks is reused. If the first page is held for review, the other page gets its own attempts.
- Regenerating one of the pages in an order updates the other too, once the new picture passes.
- A new picture or 1-4 version on the first page reaches the later page. A new picture on the later page makes it its own again.

**How.** Both pages hold the same `story_pages.image_url`, so there is no new column and no migration. Pages with different pictures or outfits send exactly the requests they did before.

**Not covered.** The store's preview still makes each preview page by itself. Picking an earlier attempt from an order's history changes only the page it was picked for.

**Undo.** Revert this commit. Both pages keep the picture, and each order goes back to making it twice.
