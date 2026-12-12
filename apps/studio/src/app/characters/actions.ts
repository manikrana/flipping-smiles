"use server";

import { createServerClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function saveCharacter(
  characterId: string | null,
  data: { name: string; description: string; reference_model?: "flux-1.1-pro" | "nano-banana" }
): Promise<string> {
  const supabase = createServerClient();

  if (characterId) {
    const { error } = await supabase
      .from("cast_characters")
      .update({ name: data.name, description: data.description, ...(data.reference_model ? { reference_model: data.reference_model } : {}) })
      .eq("id", characterId);
    if (error) throw new Error(error.message);
    revalidatePath("/characters");
    revalidatePath(`/characters/${characterId}`);
    return characterId;
  } else {
    const { data: row, error } = await supabase
      .from("cast_characters")
      .insert({ name: data.name, description: data.description, reference_url: null, reference_model: data.reference_model ?? "flux-1.1-pro" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    revalidatePath("/characters");
    redirect(`/characters/${row.id}`);
  }
}

export async function cloneCharacter(characterId: string): Promise<void> {
  const supabase = createServerClient();

  const { data: source, error } = await supabase
    .from("cast_characters")
    .select("name, description")
    .eq("id", characterId)
    .single();
  if (error || !source) throw new Error("Character not found");

  const { data: clone, error: insertError } = await supabase
    .from("cast_characters")
    .insert({
      name: `${source.name} - Clone`,
      description: source.description,
      cloned_from_id: characterId,
      reference_url: null,
      reference_model: "nano-banana",
    })
    .select("id")
    .single();
  if (insertError || !clone) throw new Error(insertError?.message ?? "Clone failed");

  revalidatePath("/characters");
  redirect(`/characters/${clone.id}`);
}

export async function deleteCharacter(characterId: string) {
  const supabase = createServerClient();
  const { error } = await supabase.from("cast_characters").delete().eq("id", characterId);
  if (error) throw new Error(error.message);
  revalidatePath("/characters");
  redirect("/characters");
}

export async function deleteCharacterReference(characterId: string, referenceId: string) {
  const supabase = createServerClient();

  const { error } = await supabase
    .from("cast_character_references")
    .delete()
    .eq("id", referenceId)
    .eq("character_id", characterId);
  if (error) throw new Error(error.message);

  // If the deleted image was the display reference, update to the most recent remaining one
  const { data: remaining } = await supabase
    .from("cast_character_references")
    .select("image_url")
    .eq("character_id", characterId)
    .order("created_at", { ascending: false })
    .limit(1);

  await supabase
    .from("cast_characters")
    .update({ reference_url: remaining?.[0]?.image_url ?? null })
    .eq("id", characterId);

  revalidatePath("/characters");
  revalidatePath(`/characters/${characterId}`);
}
