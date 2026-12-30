import type { Config } from "tailwindcss";

function themedColor(name: string, fallback: string) {
  const channels = (fallback.match(/../g) ?? []).map((hex) => parseInt(hex, 16)).join(" ");
  return `rgb(var(--color-${name}, ${channels}) / <alpha-value>)`;
}

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // "Honey Glow" — Flipping Smiles' signature color.
        brand: {
          50: themedColor("brand-50", "FFFBF2"),
          100: themedColor("brand-100", "FEF3DC"),
          200: themedColor("brand-200", "FCE4B0"),
          300: themedColor("brand-300", "F8D080"),
          400: themedColor("brand-400", "E0A84A"),
          500: themedColor("brand-500", "C98A2E"),
          600: themedColor("brand-600", "A96F20"),
          700: themedColor("brand-700", "855619"),
          800: themedColor("brand-800", "603E12"),
          900: themedColor("brand-900", "3A2A14"),
        },
        // Dusty rose — secondary accent (badges, secondary actions), not the primary signature.
        accent: {
          50: themedColor("accent-50", "FDEDF0"),
          100: themedColor("accent-100", "FBE0E4"),
          200: themedColor("accent-200", "F3B8C8"),
          400: themedColor("accent-400", "DE7D9B"),
          500: themedColor("accent-500", "C65B7C"),
          600: themedColor("accent-600", "A8455F"),
        },
        // Defined as CSS variables (globals.css) so a seasonal theme can swap
        // them site-wide; see the holiday theme in src/app/holiday.css.
        cream: "rgb(var(--color-cream) / <alpha-value>)",
        ink: "rgb(var(--color-ink) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["var(--store-font-body, var(--font-dm-sans))", "system-ui", "sans-serif"],
        display: ["var(--store-font-display, var(--font-fraunces))", "Georgia", "serif"],
        script: ["var(--font-grand-hotel)", "cursive"],
      },
      boxShadow: {
        warm: "0 4px 24px -4px rgb(var(--color-brand-500, 201 138 46) / .18)",
        card: "0 2px 16px -2px rgba(26, 26, 26, 0.08)",
        "card-hover": "0 8px 32px -4px rgba(26, 26, 26, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;
