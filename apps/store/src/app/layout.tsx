import { headers } from "next/headers";
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./holiday.css";
import "./store-theme.css";
import { storeTheme, storeThemeStyle } from "@/lib/storeTheme";
import { SiteSnowfall } from "@/components/holiday/SiteSnowfall";
import { SavedCharacterProvider } from "@/components/SavedCharacterProvider";
import { getSavedHero } from "@/lib/savedHero";
import { Nav } from "@/components/Nav";
import { ShippingNotice, noticeActive } from "@/components/ShippingNotice";
import { Footer } from "@/components/Footer";
import { PageViewTracker } from "@/components/PageViewTracker";
import { GoogleTagManager } from "@/components/GoogleTagManager";
import { CookieBox } from "@/components/CookieBox";
import { getCartId } from "@/lib/cart";
import { createServerClient } from "@/lib/supabase/server";
import { GOOGLE_FONTS_URL, GOOGLE_BOLD_FONTS_URL } from "@/lib/fonts";

// Fonts are bundled in ./fonts (latin subset, from Fontsource) rather than
// fetched from Google at build time -- a Google Fonts change broke the build.
const fraunces = localFont({
  src: [
    { path: "./fonts/fraunces-latin-300-normal.woff2", weight: "300", style: "normal" },
    { path: "./fonts/fraunces-latin-300-italic.woff2", weight: "300", style: "italic" },
    { path: "./fonts/fraunces-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/fraunces-latin-400-italic.woff2", weight: "400", style: "italic" },
    { path: "./fonts/fraunces-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/fraunces-latin-600-italic.woff2", weight: "600", style: "italic" },
    { path: "./fonts/fraunces-latin-700-normal.woff2", weight: "700", style: "normal" },
    { path: "./fonts/fraunces-latin-700-italic.woff2", weight: "700", style: "italic" },
    { path: "./fonts/fraunces-latin-900-normal.woff2", weight: "900", style: "normal" },
    { path: "./fonts/fraunces-latin-900-italic.woff2", weight: "900", style: "italic" },
  ],
  variable: "--font-fraunces",
  display: "swap",
});

const dmSans = localFont({
  src: [
    { path: "./fonts/dm-sans-latin-300-normal.woff2", weight: "300", style: "normal" },
    { path: "./fonts/dm-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/dm-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/dm-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/dm-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-dm-sans",
  display: "swap",
});

// Wordmark script — "flipping smiles" logotype, nowhere else.
const grandHotel = localFont({
  src: "./fonts/grand-hotel-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-grand-hotel",
  display: "swap",
});

export const metadata: Metadata = {
  icons: { icon: { url: "/brand/browser-icon.svg", type: "image/svg+xml" } },
  title: "Flipping Smiles — Personalized Books for Kids",
  description: "Upload a photo, pick a story, and watch your child become the 3D animated hero of their very own hardcover book.",
};

async function getCartSummary(): Promise<{ count: number; total: number }> {
  const cartId = await getCartId();
  if (!cartId) return { count: 0, total: 0 };

  const supabase = createServerClient();
  const { data } = await supabase
    .from("orders")
    .select("amount_usd")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment");

  if (!data || data.length === 0) return { count: 0, total: 0 };
  return { count: data.length, total: data.reduce((sum, o) => sum + o.amount_usd, 0) };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ count: cartCount, total: cartTotal }, savedHero] = await Promise.all([getCartSummary(), getSavedHero()]);
  const privateReview = (await headers()).get("x-store-private-review") === "1";
  const showNotice = noticeActive();
  const themeStyle = storeThemeStyle(storeTheme);
  const festive = Boolean(storeTheme.christmas);

  return (
    <html lang="en" className={`${fraunces.variable} ${dmSans.variable} ${grandHotel.variable}`}>
      <head>
        {/* Per-story cover/text fonts are chosen dynamically from the DB (see
            lib/fonts.ts), so they can't go through next/font's static imports
            like the site's own brand fonts above -- load the whole catalog
            here instead, same as apps/studio does. */}
        <link rel="stylesheet" href={GOOGLE_FONTS_URL} />
        <link rel="stylesheet" href={GOOGLE_BOLD_FONTS_URL} />
      </head>
      <body style={themeStyle} className={`min-h-screen bg-cream text-ink antialiased font-sans${festive ? " fs-holiday" : ""}${themeStyle ? " fs-themed" : ""}${showNotice ? " has-notice" : ""}`}>
        <GoogleTagManager />
        {!privateReview && <><PageViewTracker /><CookieBox /></>}
        {festive && <SiteSnowfall />}
        {showNotice && <ShippingNotice />}
        <SavedCharacterProvider initial={savedHero}>
          <Nav cartCount={cartCount} cartTotal={cartTotal} festive={festive} logo={storeTheme.logos?.header} />
          <main>{children}</main>
        </SavedCharacterProvider>
        <Footer logo={storeTheme.logos?.footer} />
      </body>
    </html>
  );
}
