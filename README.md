# Flipping Smiles design language

**Approved direction** · The stacked title-case **Flipping Smiles** wordmark with the page-flip underline. The signature is two open-book lines with one lifted corner on the upper right. Keep the same curves and folded corner in the full and compact wordmarks, stand-alone icons, and campaign artwork. The space between the lines is narrowest at the spine.

[Open the visual guide and switch seasons](design-language.html) · [See the earlier wordmark studies](wordmark-archive.html) · [See the three treatments we explored](wordmark-details.html)

## Logo kit

| Version | Use | Reference artwork |
| --- | --- | --- |
| Full stacked | Homepage features, title pages, covers and print materials with room | [Deep plum SVG](assets/wordmark-open-book.svg) · [Reversed SVG](assets/wordmark-open-book-reverse.svg) |
| Compact stacked | Narrow placements that can accommodate two lines | [Compact SVG](assets/wordmark-compact.svg) |
| Page-flip favicon | Browser tabs, pinned pages and other tiny spaces | [Browser icon SVG](assets/browser-icon.svg) |
| Page-flip tile | App or home-screen icon and profile image | [Square app icon SVG](assets/app-icon.svg) |
| Christmas edition | Seasonal homepage and campaign artwork | [Christmas wordmark proof](assets/wordmark-christmas-proof.svg) |

The title-case lettering uses the aligned outlines from the baseline. The lowercase and all-caps proofs belong to the design archive. Use the full name wherever it remains readable. The page-flip signature can stand alone in tiny spaces or next to an existing profile name.

**Starting sizes to proof:** Try the full stacked mark at 144 px wide and up and the compact mark at 104–143 px. When the full name will not fit comfortably, use the page-flip icon with the name available as an accessible label. Give it clear space of at least one capital **I** width. In print, confirm minimum size on the actual book stock at 100% before widening rollout. Use a cream patch or the reversed mark on illustrated covers if the letters blend into the image.

## Color, type and graphics

- **Brand colors.** Use deep plum `#382535` and deep coral `#AF3946` on warm paper `#FFF7E8`. On plum, use cream lettering, sunny yellow page lines `#FFD45E`, and a coral corner `#FF8075`. For one-ink print, render the lines and corner in the same ink. Pale mauve `#F3E6F0` is an everyday campaign surface. Keep functional error, success and focus colors distinct from campaign colors.
- **Type.** Use the outlined artwork for the logo, Fraunces for editorial headlines, and DM Sans for navigation, pricing and body copy. Keep live text in banners wherever the medium allows it.
- **Page edge.** Reuse the two curves and lifted corner together as a section divider or a crop at a banner edge. Keep both lines visible and use one instance per composition. Keep the book cover or character image as the main artwork.
- **Photos and illustration.** Use approved artwork and customer imagery only where we have permission. Use a clear title, a recognizable cover or child-to-character example, and one action per campaign.
- **Motion.** A short page reveal can work in a banner or social clip. The static design carries the message and is the default when reduced motion is enabled.

## Applications

| Surface | Placement and format |
| --- | --- |
| Store header and footer | Compact stacked mark in the header. Use the page-flip icon where the wordmark will not fit. Use the reversed stacked mark on a dark footer. Home link label is **Flipping Smiles**. |
| Homepage, collections and ads | One promise, one illustration or cover, one CTA. Design wide `1440 × 640` and mobile `390 × 560` compositions separately. Keep important content clear of crop edges and place text on a solid or quiet area. |
| Cart, checkout and tracking | Use the evergreen mark and keep prices, delivery, payment and order states visually dominant. |
| Browser and app | Proof the favicon at 16 and 32 px on light and dark browser chrome. Use the opaque plum tile for app and home-screen artwork, and check circular and rounded masks. Prepare platform-specific PNG exports when shipping. [Web app icon guidance](https://web.dev/articles/maskable-icon) · [Apple app icon guidance](https://developer.apple.com/design/human-interface-guidelines/app-icons) |
| Social and sharing | Keep the page-flip tile as the profile image. Use evergreen or campaign templates for square `1080 × 1080`, feed `1080 × 1350`, stories `1080 × 1920` and share image `1200 × 630`. Give each destination its own crop. |
| Email and gift notes | Use the evergreen wordmark for receipts, tracking, and PDF delivery. Give the image a text alternative. Use seasonal artwork for marketing emails and gift announcements. |
| Book, customer PDF and print | Use the same approved publisher imprint in the Store preview, customer spread PDF and corresponding print artwork. Check the front, spine, back, and brand page independently for fit, readability and trim safety. The book title and artwork lead. Save the mark version with approved artwork for repeat prints. |
| Inserts, packaging and vendor use | Start with a one-ink bookmark, sticker, or thank-you card if fulfillment supports it. Proof legibility on kraft and warm paper. Confirm what the vendor can include before promising branded packaging. |

## Seasonal campaign framework

Each event is one entry in [seasonal-themes.js](seasonal-themes.js). The [visual guide](design-language.html#campaigns) renders every entry against the same title-case outlines and page-flip underline. The banner background and lettering finish can be previewed independently.

| Layer | What changes for an event | Where it shows |
| --- | --- | --- |
| Campaign palette | Set `ink` and `paper`. The ink drives the lettering and the solid page lines. The lifted corner uses the ornament color or deep coral. The paper color sets the backdrop. | Homepage hero, feature banners, collection pages, and marketing graphics. |
| Background gradient | Add a light `gradientEnd` color to blend with the campaign paper. The solid paper color is the fallback. | Homepage hero and campaign banners, including mobile previews. |
| Ink finish | Solid ink uses the campaign color. Patterned ink clips a registered texture inside the letters. Gradient ink blends from the campaign color to `inkFinish.gradientTone`. Shiny ink adds a color sweep with a bright glint using `inkFinish.shine`. | The large wordmark and both banner layouts follow the selected finish. Gradient and shiny ink also paint both open-book lines in the occasion icon proofs. |
| Ornament | Leave `ornament` empty or choose one registered shape and its colors. Place it in the reserved space above the **g** in **Flipping**. | Campaign marks in the wide and mobile banner previews. The evergreen compact logo keeps the space clear. |

| Edition | Ink on paper | Optional lettering finish | Ornament |
| --- | --- | --- | --- |
| Everyday | Plum `#382535` on pale mauve `#F3E6F0` | Solid by default, with plum paper dots available | — |
| Christmas | Evergreen `#244F3F` on pale pine `#E8F1E6` | Pine knit in two greens | Cranberry Santa hat |
| Valentine’s | Berry `#8F3655` on blush `#F9E6EC` | Rose paper dots | Berry heart, shown as a placeholder |
| Birthday | Violet `#563D82` on lavender `#EFE7FB` | Lavender sprinkles | Peach cake with a candle |
| Back to school | Ink blue `#264A73` on pale blue `#E8EFF7` | Blue notebook grid | Gold backpack |

### Add an event

1. Duplicate an event entry with a new ID and give it a short display name, campaign label, and headline. Set the ink and paper first, then proof the solid version.
2. Reuse a registered pattern and ornament where appropriate. A new motif belongs in the visual guide’s SVG definitions. Keep the same ornament anchor above the **g** and use only one ornament per mark. Keep both page lines visible in solid ink and retain the lifted corner. Check that the letter counters and silhouette stay clear.
3. Review the large mark and both campaign previews. Check the ornament, lettering, and CTA contrast at the actual display sizes. If the lettering texture disappears in a very small placement, use solid seasonal ink there.
4. For a live campaign, record its owner, local start and end times with a timezone, featured story IDs, approved artwork, and verified delivery claims. The current guide lets us preview themes manually. Live scheduling belongs in the Store rollout. Outside the campaign window, use Everyday.
5. Keep the browser and app icons, checkout, tracking, receipts, and print imprint evergreen. Use the seasonal mark on campaign pages and promotional assets.

### Ink on small surfaces

The banner background and the ink finish are independent. The wordmark’s page lines and lifted corner stay solid. When the two lines stand alone as an occasion icon, they use the same gradient or shine colors as the lettering. The lifted corner keeps its solid accent. Patterned lettering pairs with a solid icon so the two lines stay clear. Shine uses a static color sweep with a bright glint and small sparkles around the wordmark. The occasion icon proofs show 16 px browser, app tile, and round profile formats. Use solid ink if either line gets lost at actual size. The evergreen icon kit is the default for the live Store.

### Website color roles

| Surface | Color treatment |
| --- | --- |
| Header, footer and product details | Use warm paper or deep plum for the main surfaces. Keep navigation, body text and prices in the core palette. |
| Homepage hero and featured collections | Use the campaign tint or gradient for the backdrop. Keep headlines in deep plum and use campaign ink for short labels, text links, and the primary campaign button with warm paper text. |
| Cards and form fields | Use solid neutral backgrounds. Keep focus, validation, and order status colors consistent across campaigns. |
| Cart, checkout and tracking | Use the everyday palette throughout the order flow. |

| Edition | Banner background |
| --- | --- |
| Everyday | Pale mauve |
| Christmas | Pale pine to candlelight |
| Valentine’s | Blush to warm cream |
| Birthday | Lavender to peach |
| Back to school | Pale blue to warm paper |

Keep the gradient behind the composition and the primary button solid. Check text and control contrast along the entire gradient, including both stops, and recheck after any palette change, at mobile size, and over any added imagery. Review the full Store journey before rollout, including hover and focus states, dark surfaces, links, and the return to Everyday.

## Rollout

1. Review the digital proofs at full and compact sizes, including the Christmas **g**. Test the icon against real browser and phone backgrounds.
2. Put the approved exports in the Store and replace the current logo slots, browser icon and share metadata in one release. The Store currently uses a sitewide Christmas switch. Move seasonal treatment into dated campaigns before adding more occasions.
3. Proof one book’s cover, spine, customer PDF and print output before adding the publisher imprint to other book templates. Check the preview and print against the same artwork version.
4. Apply the evergreen assets to email and tracking, then publish campaign banner templates. Confirm fulfillment support before adding printed inserts.

The linked artwork and visual guide live in these docs. This kit has not been applied to the Store, Studio, or print exports.

## Store theme implementation

Set `STORE_THEME` when starting the Store. The default, `current`, keeps the existing Christmas presentation. `classic` uses the existing non-holiday Store. `everyday` applies the page-flip identity on warm paper, and `christmas-shiny` applies the shiny wordmark and midnight, mint, gold, and cranberry palette.

Add a theme in [storeTheme.ts](https://github.com/manikrana/flipping-smiles/blob/main/apps/store/src/lib/storeTheme.ts). Choose the header and footer artwork, palette, bundled fonts, card and background colors, focus color, and Stripe appearance together. The shared Store color utilities carry those choices across the catalog, preview, cart, and order pages. Keep story illustration and book typography with each story. Keep success, error, and tracking status colors meaningful across themes.

Check a new theme on the homepage, a book page, a form, and checkout at both mobile and desktop widths. Verify hover, focus, and disabled states. The Stripe form has its own theme because it renders separately from the Store.
