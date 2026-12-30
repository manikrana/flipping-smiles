import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";

const COOKIE = "flippingsmiles_cast";
const LEGACY_COOKIE = "flippingsmiles_hero";
const MAX_AGE = 60 * 60 * 24 * 30;
const OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: MAX_AGE,
  path: "/",
};

type HeroAnswers = {
  characterId: string;
  heroName: string;
  gender: "boy" | "girl";
  age: number | null;
};
type CastMember = HeroAnswers & { id: string; role: "child" | "parent" };
type SavedCast = { primaryId: string; members: CastMember[] };
export type SavedHero = HeroAnswers & { cartoonUrl: string };

type Purpose = "cast" | "character-selection";

function signature(purpose: Purpose, payload: string): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Missing saved character signing configuration.");
  return createHmac("sha256", secret).update(`flippingsmiles:v1:${purpose}:${payload}`).digest();
}

function seal(purpose: Purpose, data: unknown): string {
  const expires = Date.now() + MAX_AGE * 1000;
  const payload = Buffer.from(JSON.stringify({ expires, data })).toString("base64url");
  return `${payload}.${signature(purpose, payload).toString("base64url")}`;
}

function open<T>(purpose: Purpose, value?: string | null): T | null {
  if (!value || value.length > 3500) return null;
  const [payload, mac, extra] = value.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(purpose, payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const { expires, data } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof expires === "number" && expires > Date.now() ? (data as T) : null;
  } catch {
    return null;
  }
}

async function readCast(): Promise<SavedCast | null> {
  return open<SavedCast>("cast", (await cookies()).get(COOKIE)?.value);
}

function primaryMember(cast: SavedCast | null): CastMember | undefined {
  return cast?.members.find((member) => member.id === cast.primaryId);
}

export function characterSelectionProof(characterId: string): string {
  return seal("character-selection", characterId);
}

export async function canUseCharacter(characterId: string, proof?: string | null): Promise<boolean> {
  return open<string>("character-selection", proof) === characterId
    || primaryMember(await readCast())?.characterId === characterId;
}

/** Stores an illustration reference and the answers for the current child. */
export async function rememberHero(hero: HeroAnswers): Promise<void> {
  const store = await cookies();
  const cast = await readCast();
  const id = cast?.primaryId ?? randomUUID();
  const member: CastMember = { ...hero, id, role: "child" };
  const members = (cast?.members ?? []).filter((previous) => previous.id !== id);
  store.set(COOKIE, seal("cast", { primaryId: id, members: [...members, member] }), OPTIONS);
  if (store.has(LEGACY_COOKIE)) store.delete(LEGACY_COOKIE);
}

export async function forgetHero(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
  if (store.has(LEGACY_COOKIE)) store.delete(LEGACY_COOKIE);
}

export async function getSavedHero(): Promise<SavedHero | null> {
  const hero = primaryMember(await readCast());
  if (!hero) return null;
  const supabase = createServerClient();
  const { data } = await supabase.from("characters").select("cartoon_image_url")
    .eq("id", hero.characterId).eq("generation_status", "done").eq("is_default", false).maybeSingle();
  if (!data?.cartoon_image_url) return null;
  const cartoonUrl = (await signAssets(supabase, [data.cartoon_image_url]))[data.cartoon_image_url];
  if (!cartoonUrl) return null;
  return { characterId: hero.characterId, heroName: hero.heroName, gender: hero.gender, age: hero.age, cartoonUrl };
}
