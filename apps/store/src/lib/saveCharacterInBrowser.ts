"use client";

import { updateSavedCharacter } from "@/app/savedCharacterActions";

// Serialize changes across this browser's tabs so each request sees the
// latest cookie and can reject edits based on an earlier profile.
export async function saveCharacterInBrowser(change: Parameters<typeof updateSavedCharacter>[0]) {
  if (navigator.locks) {
    return navigator.locks.request("flippingsmiles-saved-character", () => updateSavedCharacter(change));
  }
  return updateSavedCharacter(change);
}
