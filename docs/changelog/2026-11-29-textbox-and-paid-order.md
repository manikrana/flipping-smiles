# Text box position, box shape, and the paid-order page

## Text box: one rule everywhere
Every place a page's text is drawn now follows the same rule:
- **Position:** the page's saved `vertical_align` (top, centre or bottom). If none is saved, bottom, the database default.
- **Spacing:** the frosted box sits 8% in from the top/bottom edge and may reach 6% from each side.
- **Shape:** padding 2.5% and corner radius 2.5% of the page height, so it looks the same at any size.

| Renderer | Before |
|---|---|
| Studio order preview (spread and split text pages) | Ignored the setting; always centred |
| Studio story-editor preview | No setting meant centre; box flush to the edge; narrower than print |
| Studio position picker | Fixed-pixel padding and corners |
| Printed PDF (spread text) | Box ~3% from the edge instead of 8% |
| Overlay layouts: text baked into page images | Ignored the setting; always bottom |
| Store overlay preview | Ignored the setting |
| Store spread preview | Box 8% from the sides (print: 6%) |

## Paid-order page
The order page (the link in the confirmation email) didn't know the order was paid. It showed "Step 2 of 3", Regenerate buttons, "Try a different photo" and "Checkout · $X" again. Once an order is past `pending_payment` the page now:
- shows "Order placed ✓";
- labels the pages as the child's book, not a sneak peek;
- shows a status message ("We're creating Kyra's book…", or "ready, check your email");
- hides regenerate, checkout and the photo swap.
