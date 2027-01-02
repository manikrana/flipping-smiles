import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";

const COOKIE = "flippingsmiles_saved_character";
const LEGACY_COOKIES = ["flippingsmiles_hero", "flippingsmiles_cast"];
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
type SavedCast = { primaryId: string; revision: string; members: CastMember[] };
export type SavedCharacterProfile = HeroAnswers & { revision: string };
export type SavedHero = SavedCharacterProfile & { cartoonUrl: string | null };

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

export function hasCharacterProof(characterId: string, proof?: string | null): boolean {
  return open<string>("character-selection", proof) === characterId;
}

export async function canUseCharacter(characterId: string, proof?: string | null): Promise<boolean> {
  return hasCharacterProof(characterId, proof)
    || primaryMember(await readCast())?.characterId === characterId;
}

type Change =
  | { action: "remember" | "replace"; hero: HeroAnswers; revision: string | null }
  | { action: "rename"; name: string; revision: string }
  | { action: "forget"; revision: string };

export const SAVED_CHARACTER_CHANGED = "The saved character changed. Open the menu again and review the current character.";

export async function changeSavedHero(change: Change): Promise<{ profile: SavedCharacterProfile | null } | null> {
  const cast = await readCast();
  const current = primaryMember(cast);
  if ((cast?.revision ?? null) !== change.revision) return null;
  if (change.action === "remember" ? current : !current) return null;

  const store = await cookies();
  let profile: SavedCharacterProfile | null = null;
  if (change.action === "forget") {
    store.delete(COOKIE);
  } else {
    const id = current?.id ?? randomUUID();
    const hero = change.action === "rename" && current ? { ...current, heroName: change.name } :
      ("hero" in change ? change.hero : null);
    if (!hero) return null;
    const members = (cast?.members ?? []).filter((member) => member.id !== id);
    members.push({ ...hero, id, role: "child" });
    const revision = randomUUID();
    const { characterId, heroName, gender, age } = hero;
    profile = { characterId, heroName, gender, age, revision };
    store.set(COOKIE, seal("cast", { primaryId: id, revision, members }), OPTIONS);
  }
  for (const name of LEGACY_COOKIES) {
    if (store.has(name)) store.delete(name);
  }
  return { profile };
}

export const getSavedHero = cache(async (): Promise<SavedHero | null> => {
  const cast = await readCast();
  const hero = primaryMember(cast);
  if (!cast || !hero) return null;
  const profile = {
    characterId: hero.characterId, heroName: hero.heroName, gender: hero.gender,
    age: hero.age, revision: cast.revision,
  };
  try {
    const supabase = createServerClient();
    const { data } = await supabase.from("characters").select("cartoon_image_url")
      .eq("id", hero.characterId).eq("generation_status", "done").eq("is_default", false).maybeSingle();
    const path = data?.cartoon_image_url;
    const cartoonUrl = path ? (await signAssets(supabase, [path]))[path] ?? null : null;
    return { ...profile, cartoonUrl };
  } catch {
    return { ...profile, cartoonUrl: null };
  }
});
