import { cookies } from "next/headers";
import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";

// Remembers the last character this browser made, so a parent can star the same
// child in another book without uploading the photo again. Only the character's
// id and the form answers are kept, in a cookie page scripts can't read. The
// photo itself is never stored anywhere.
const COOKIE = "flippingsmiles_hero";

const OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 60 * 60 * 24 * 30, // 30 days, same as the cart
  path: "/",
};

type HeroAnswers = { characterId: string; heroName: string; gender: "boy" | "girl"; age: number | null };
export type SavedHero = HeroAnswers & { cartoonUrl: string };

/** Server Actions only (cookies can't be set while a page renders). */
export async function rememberHero(hero: HeroAnswers): Promise<void> {
  (await cookies()).set(COOKIE, JSON.stringify(hero), OPTIONS);
}

export async function forgetHero(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function getSavedHero(): Promise<SavedHero | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const hero = JSON.parse(raw) as HeroAnswers;
    if (typeof hero.characterId !== "string" || typeof hero.heroName !== "string") return null;
    const supabase = createServerClient();
    const { data } = await supabase.from("characters").select("cartoon_image_url")
      .eq("id", hero.characterId).eq("generation_status", "done").eq("is_default", false).maybeSingle();
    if (!data?.cartoon_image_url) return null;
    const cartoonUrl = (await signAssets(supabase, [data.cartoon_image_url]))[data.cartoon_image_url];
    if (!cartoonUrl) return null;
    return {
      characterId: hero.characterId,
      heroName: hero.heroName,
      gender: hero.gender === "girl" ? "girl" : "boy",
      age: Number.isInteger(hero.age) ? hero.age : null,
      cartoonUrl,
    };
  } catch {
    return null;
  }
}
