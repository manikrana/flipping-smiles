import type { Appearance } from "@stripe/stripe-js";
import type { CSSProperties } from "react";

type StoreTheme = {
  christmas?: {
    storySlug: string;
    backdrop: string;
    cover: string;
    character: string;
  };
  logos?: { header: string; footer: string };
  colors?: Record<string, string>;
  fonts?: { body: string; display: string };
  surfaces?: {
    card: string;
    raised: string;
    dark: string;
    gradient: string;
    onAction: string;
    focus: string;
  };
  stripe?: Appearance;
};

const christmas = {
  storySlug: "the-night-of-christmas-magic",
  backdrop: "/holiday/hero-night-village.jpg",
  cover: "/holiday/hero-christmas-cover.webp",
  character: "/holiday/hero-christmas-character.webp",
};

const legacyStripe: Appearance = {
  theme: "night",
  variables: {
    colorPrimary: "#C98A2E",
    colorBackground: "#1c2a52",
    colorText: "#f6efe2",
    borderRadius: "12px",
  },
};

const themes: Record<string, StoreTheme> = {
  current: { christmas, stripe: legacyStripe },
  classic: {},
  everyday: {
    logos: { header: "/brand/wordmark-page-flip.svg", footer: "/brand/wordmark-page-flip-reverse.svg" },
    colors: {
      cream: "255 247 232",
      ink: "56 37 53",
      "brand-50": "255 244 222",
      "brand-100": "251 227 185",
      "brand-200": "247 211 154",
      "brand-300": "236 179 109",
      "brand-400": "185 100 42",
      "brand-500": "145 67 28",
      "brand-600": "115 49 25",
      "brand-700": "94 41 24",
      "brand-800": "75 36 29",
      "brand-900": "54 32 33",
      "accent-50": "255 241 240",
      "accent-100": "248 218 218",
      "accent-200": "239 185 187",
      "accent-400": "221 110 113",
      "accent-500": "177 69 84",
      "accent-600": "139 50 70",
    },
    fonts: { body: "var(--font-dm-sans)", display: "var(--font-fraunces)" },
    surfaces: {
      card: "#FFFCF5",
      raised: "#F9E8D3",
      dark: "#382535",
      gradient: "linear-gradient(135deg, #FFF7E8, #F3E6F0)",
      onAction: "#FFFFFF",
      focus: "#8F3655",
    },
    stripe: {
      theme: "stripe",
      variables: {
        colorPrimary: "#91431C",
        colorBackground: "#FFFCF5",
        colorText: "#382535",
        borderRadius: "12px",
      },
    },
  },
  "christmas-shiny": {
    christmas,
    logos: { header: "/brand/wordmark-christmas-shiny.svg", footer: "/brand/wordmark-christmas-shiny.svg" },
    colors: {
      cream: "15 24 48",
      ink: "246 239 226",
      "brand-50": "42 64 84",
      "brand-100": "37 57 83",
      "brand-200": "47 70 95",
      "brand-300": "208 175 100",
      "brand-400": "97 214 161",
      "brand-500": "255 213 106",
      "brand-600": "255 227 155",
      "brand-700": "255 237 193",
      "brand-800": "255 244 214",
      "brand-900": "255 249 230",
      "accent-50": "54 36 68",
      "accent-100": "75 46 81",
      "accent-200": "139 60 88",
      "accent-400": "255 120 152",
      "accent-500": "218 87 126",
      "accent-600": "171 60 97",
    },
    fonts: { body: "var(--font-dm-sans)", display: "var(--font-fraunces)" },
    surfaces: {
      card: "#1B304B",
      raised: "#243D59",
      dark: "#101C35",
      gradient: "linear-gradient(135deg, #152440, #233751 58%, #432943)",
      onAction: "#17223D",
      focus: "#61D6A1",
    },
    stripe: {
      theme: "night",
      variables: {
        colorPrimary: "#FFD56A",
        colorBackground: "#1B304B",
        colorText: "#F6EFE2",
        borderRadius: "12px",
      },
    },
  },
};

const selected = process.env.STORE_THEME;
export const storeTheme = selected && Object.hasOwn(themes, selected) ? themes[selected] : themes.current;

export function storeThemeStyle(theme: StoreTheme): CSSProperties | undefined {
  if (!theme.colors || !theme.fonts || !theme.surfaces) return undefined;
  return {
    ...Object.fromEntries(Object.entries(theme.colors).map(([name, channels]) => [`--color-${name}`, channels])),
    "--store-font-body": theme.fonts.body,
    "--store-font-display": theme.fonts.display,
    "--store-card": theme.surfaces.card,
    "--store-raised": theme.surfaces.raised,
    "--store-dark": theme.surfaces.dark,
    "--store-gradient": theme.surfaces.gradient,
    "--store-on-action": theme.surfaces.onAction,
    "--store-focus": theme.surfaces.focus,
  } as CSSProperties;
}
