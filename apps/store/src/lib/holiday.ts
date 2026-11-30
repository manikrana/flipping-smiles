// Holiday ("Midnight Snow") homepage layer, Christmas 2026.
//
// Everything seasonal on the homepage hangs off this one switch: the navy
// theme (src/app/holiday.css, scoped to .fs-holiday), falling snow, string
// lights and Santa hat in the nav, snow caps on the CTAs, hanging ornaments,
// the snowdrift on the final banner, and the night-sky hero with the
// Christmas book as a 3D hardcover. Set to false and push to put the regular
// homepage back; nothing else needs to change. See
// docs/changelog/2026-11-30-holiday-homepage.md.
export const HOLIDAY_MODE = true;

// The book shown as a hardcover in the holiday hero.
export const HOLIDAY_HERO_STORY_SLUG = "the-night-of-christmas-magic";

// Stripe's payment form renders in its own frame, so the page theme can't
// reach it: give it Stripe's dark "night" theme in the holiday colors.
export const STRIPE_APPEARANCE = HOLIDAY_MODE
  ? {
      theme: "night" as const,
      variables: {
        colorPrimary: "#C98A2E",
        colorBackground: "#1c2a52",
        colorText: "#f6efe2",
        borderRadius: "12px",
      },
    }
  : undefined;
