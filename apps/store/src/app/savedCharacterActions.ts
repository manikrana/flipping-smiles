"use server";

import { changeSavedHero, hasCharacterProof, SAVED_CHARACTER_CHANGED, type SavedCharacterProfile } from "@/lib/savedHero";

type CharacterChange =
  | { action: "remember"; revision: null }
  | { action: "replace"; revision: string };

type SavedCharacterChange =
  | (CharacterChange & { characterId: string; proof: string; name: string; gender: "boy" | "girl"; age: number | null })
  | { action: "rename"; revision: string; name: string }
  | { action: "forget"; revision: string };

export async function updateSavedCharacter(change: SavedCharacterChange): Promise<{ error: string } | { profile: SavedCharacterProfile | null }> {
  if (!change || (change.action === "remember" ? change.revision !== null : typeof change.revision !== "string")) {
    return { error: SAVED_CHARACTER_CHANGED };
  }
  if (change.action === "forget") {
    return await changeSavedHero(change) ?? { error: SAVED_CHARACTER_CHANGED };
  }

  const name = typeof change.name === "string"
    ? change.name.replace(/[{}*_$<>]/g, "").trim().replace(/\s+/g, " ").slice(0, 24)
    : "";
  if (!name) return { error: "Enter your child’s first name." };
  if (change.action === "rename") {
    return await changeSavedHero({ ...change, name }) ?? { error: SAVED_CHARACTER_CHANGED };
  }
  if ((change.action !== "remember" && change.action !== "replace") ||
    typeof change.characterId !== "string" || typeof change.proof !== "string" ||
    !hasCharacterProof(change.characterId, change.proof)) {
    return { error: "This character couldn’t be saved. Please create a new one from your photo." };
  }

  const age = change.age != null && Number.isInteger(change.age) && change.age >= 1 && change.age <= 12
    ? change.age : null;
  const hero = { characterId: change.characterId, heroName: name, gender: change.gender === "girl" ? "girl" as const : "boy" as const, age };
  return await changeSavedHero({ action: change.action, hero, revision: change.revision })
    ?? { error: SAVED_CHARACTER_CHANGED };
}
