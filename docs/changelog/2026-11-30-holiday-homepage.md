# Holiday theme ("Midnight Snow") and new logo

A Christmas look for the store homepage, layered on top of the existing page, plus the new official logo.

## What changed

| Area | Change |
|---|---|
| Colors | Homepage switches from Honey Glow to a snowy night: navy sections, cream text, cranberry final banner, red and green glows. Nav and footer go navy on the homepage only. |
| Hero | Moonlit snowy-village illustration behind it (`public/holiday/hero-night-village.jpg`, darkened behind the text); shorter 3-line headline; the Christmas book ("the-night-of-christmas-magic") as a 3D hardcover with a "New for Christmas" badge and holly; the child's photo as a polaroid with an arrow onto the book. Falls back to the regular photo, cartoon and scene hero if the Christmas book or its cover isn't available. |
| Decorations | Faint falling snowflakes; twinkling string lights under the nav pill; Santa hat on the logo; snow caps on every "Try Now for Free" button; hanging ornaments by "Choose your adventure"; snowdrift on the final banner. The final banner's button turns gold so the snow shows on it. |
| Logo | `public/brand/logo-horizontal.png` replaced with the new official logo (transparent background), used in both nav and footer. `logo-horizontal-dark.png` is no longer used. |
| Accessibility | All decorations are hidden from screen readers and ignore clicks; snow, twinkling and swaying stop for visitors who turn on reduced motion. |

## Files
- `apps/store/src/lib/holiday.ts`: the on/off switch (`HOLIDAY_MODE`) and the hero book's slug
- `apps/store/src/app/holiday.css`: navy theme (scoped to `.fs-holiday`) and the decoration styles
- `apps/store/src/components/holiday/*`: Snowfall, SnowCap, StringLights, HeroBackdrop, HolidayHeroBook, Decorations
- `apps/store/public/holiday/hero-night-village.jpg`: hero background
- `apps/store/src/app/page.tsx`, `components/Nav.tsx`, `components/Footer.tsx`, `app/layout.tsx`: wiring

Other pages (books, create flow, cart, orders) are unchanged apart from the new logo.

## Turning it off after the holidays
Set `HOLIDAY_MODE = false` in `apps/store/src/lib/holiday.ts`, commit and push. The homepage goes back to the regular Honey Glow design; the new logo stays.

To remove it completely instead, revert this commit (`git log --oneline --grep "holiday homepage"`) and push. That also brings back the old logo.

## Update: site-wide (Nov 30)
- The navy theme now covers every page, not just the homepage: `.fs-holiday` sits on `<body>`, and the store's `ink`/`cream` colors are CSS variables (`globals.css`, `tailwind.config.ts`) that the theme swaps. `holiday.css` handles white cards, inputs, page gradients, dark sections/buttons and glass.
- String lights and the Santa hat show on every page. Falling snow shows everywhere except the create flow, the order preview, checkout and the cart.
- Stripe's payment form uses its dark "night" theme in the holiday colors (`STRIPE_APPEARANCE` in `lib/holiday.ts`).
- Fixed the missing hero background: the beta gate (`middleware.ts`) now lets `/holiday/*` images through, like `/brand/*`, so the image optimizer can load them.
- `HOLIDAY_MODE = false` still switches all of it off at once.
