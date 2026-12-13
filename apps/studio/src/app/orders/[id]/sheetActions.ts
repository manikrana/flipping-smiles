"use server";

// "Regenerate character sheet": remake the child's reference sheets from the
// EXISTING cartoon avatar (no new avatar, no photo needed), for when the
// avatar is right but the sheets drifted from it -- e.g. the body sheet
// gave a child with pulled-back hair a loose bob, so pages that follow the
// sheet disagree with pages that follow the face.
//
// Remakes:
//   - the 4-panel body sheet  (characters.sheet_url)
//   - the head turnaround     (characters.head_sheet_url)
// and clears this order's costumed sheet (orders.costumed_sheet_url) so the
// next page or cover generation rebuilds it from the new body sheet.
// Nothing else changes: the avatar, already-generated pages and the cover
// stay as they are until regenerated.
//
// Uses the same sheet generators and hair rules as the normal pipeline
// (generateCharacterSheetBuffer / generateHeadSheetBuffer with the
// character's photo_bun_visible when ORDER_GENERATION_QUALITY is on).

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { signAsset } from "@/lib/supabase/assets";
import { generateCharacterSheetBuffer, generateCheckedHeadSheet, GeminiNoImageError } from "@/lib/gemini";
import { logGeminiCall } from "@/lib/geminiLog";
import { generationQualityEnabled } from "@/lib/generationQuality";

const SAFETY_ATTEMPTS = 3;

// Close-up child images are intermittently blocked by Gemini's safety
// classifier; retry only that, the same as the order pipeline does.
async function withSafetyRetry(make: () => Promise<Buffer>): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= SAFETY_ATTEMPTS; attempt++) {
    try {
      return await make();
    } catch (err) {
      lastError = err;
      const blocked = err instanceof GeminiNoImageError && err.finishReason === "IMAGE_SAFETY";
      if (!blocked) break;
    }
  }
  throw lastError;
}

export async function regenerateCharacterSheets(orderId: string): Promise<{ ok: true } | { error: string }> {
  const supabase = createServerClient();

  const { data: order } = await supabase.from("orders").select("id, character_id").eq("id", orderId).single();
  if (!order?.character_id) return { error: "This order has no character." };

  const { data: character } = await supabase
    .from("characters")
    .select("id, cartoon_image_url, is_default, photo_bun_visible")
    .eq("id", order.character_id)
    .single();
  if (!character) return { error: "Character not found." };
  if (!character.cartoon_image_url) return { error: "This character has no avatar yet." };
  // Ready-made characters are shared by every order that picks them;
  // changing their sheet here would silently change those orders too.
  if (character.is_default) return { error: "This is a ready-made character shared by other orders; edit it under Default Characters instead." };

  const photoBun = generationQualityEnabled() ? (character.photo_bun_visible ?? null) : undefined;
  const avatarUrl = await signAsset(supabase, character.cartoon_image_url);

  // The body sheet is required; the head turnaround only sharpens faces, so
  // a failure there clears it (pages fall back to portrait + body sheet, as
  // the pipeline already does) rather than keeping a turnaround that may
  // disagree with the new body sheet.
  const [body, head] = await Promise.allSettled([
    withSafetyRetry(() => generateCharacterSheetBuffer(avatarUrl, photoBun)),
    generateCheckedHeadSheet(avatarUrl, photoBun, (kind) =>
      logGeminiCall(supabase, { callType: kind === "sheet" ? "character_head_sheet" : "character_head_sheet_judge", orderId })),
  ]);
  if (body.status === "rejected") return { error: `Character sheet failed: ${(body.reason as Error)?.message ?? "unknown error"}` };

  const stamp = Date.now();
  const sheetPath = `characters/${character.id}/sheet-${stamp}.png`;
  const { error: sheetErr } = await supabase.storage.from("assets").upload(sheetPath, body.value, { contentType: "image/png", upsert: true });
  if (sheetErr) return { error: `Upload failed: ${sheetErr.message}` };
  await logGeminiCall(supabase, { callType: "character_sheet", orderId });

  let headSheetPath: string | null = null;
  if (head.status === "fulfilled") {
    headSheetPath = `characters/${character.id}/head-sheet-${stamp}.png`;
    const { error: headErr } = await supabase.storage.from("assets").upload(headSheetPath, head.value.buffer, { contentType: "image/png", upsert: true });
    if (headErr) headSheetPath = null;
  } else {
    console.warn("[regenerate-sheets] head turnaround failed, clearing it:", (head.reason as Error)?.message);
  }

  const { error: updErr } = await supabase
    .from("characters")
    .update({ sheet_url: sheetPath, head_sheet_url: headSheetPath })
    .eq("id", character.id);
  if (updErr) return { error: `Saving the new sheet failed: ${updErr.message}` };

  // Rebuilt from the new body sheet on the next page/cover generation.
  await supabase.from("orders").update({ costumed_sheet_url: null }).eq("id", orderId);

  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

// "Regenerate head views": remake ONLY the 6-panel head turnaround from the
// current avatar, with the likeness/glasses/direction judge and up to two
// retries. Body sheet, costume sheet and avatar are untouched. Pages already
// made don't change until they're regenerated.
export async function regenerateHeadViews(orderId: string): Promise<{ ok: true; verified: boolean; reason: string } | { error: string }> {
  const supabase = createServerClient();
  const { data: order } = await supabase.from("orders").select("id, character_id").eq("id", orderId).single();
  if (!order?.character_id) return { error: "This order has no character." };
  const { data: character } = await supabase
    .from("characters")
    .select("id, cartoon_image_url, is_default, photo_bun_visible")
    .eq("id", order.character_id)
    .single();
  if (!character) return { error: "Character not found." };
  if (!character.cartoon_image_url) return { error: "This character has no avatar yet." };
  if (character.is_default) return { error: "This is a ready-made character shared by other orders; edit it under Default Characters instead." };

  const photoBun = generationQualityEnabled() ? (character.photo_bun_visible ?? null) : undefined;
  const avatarUrl = await signAsset(supabase, character.cartoon_image_url);
  let result: Awaited<ReturnType<typeof generateCheckedHeadSheet>>;
  try {
    result = await generateCheckedHeadSheet(avatarUrl, photoBun, (kind) =>
      logGeminiCall(supabase, { callType: kind === "sheet" ? "character_head_sheet" : "character_head_sheet_judge", orderId }));
  } catch (err) {
    return { error: `Head views failed: ${(err as Error)?.message ?? "unknown error"}` };
  }

  const path = `characters/${character.id}/head-sheet-${Date.now()}.png`;
  const { error: upErr } = await supabase.storage.from("assets").upload(path, result.buffer, { contentType: "image/png", upsert: true });
  if (upErr) return { error: `Upload failed: ${upErr.message}` };
  const { error: updErr } = await supabase.from("characters").update({ head_sheet_url: path }).eq("id", character.id);
  if (updErr) return { error: `Saving the head views failed: ${updErr.message}` };

  revalidatePath(`/orders/${orderId}`);
  return { ok: true, verified: result.verified, reason: result.reason };
}
