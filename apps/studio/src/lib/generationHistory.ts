import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { createServerClient } from "@/lib/supabase/server";
import { NANO_BANANA_2_MODEL } from "@/lib/gemini";
import { QUALITY_PROMPT_VERSION, type HeadAngle } from "@/lib/generationQuality";

type Client = ReturnType<typeof createServerClient>;
export const HISTORY_BUCKET = "generation-history";
const HISTORY_DAYS = 30;

export function historyCutoff() {
  return new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
}

export async function pruneGenerationHistory(supabase: Client) {
  const { data, error } = await supabase.from("order_generation_history").select("id")
    .or(`created_at.lt.${historyCutoff()},order_id.is.null`).limit(200);
  if (error) throw error;
  if (!data?.length) return;
  const ids = data.map((row) => row.id);
  const removed = await supabase.storage.from(HISTORY_BUCKET)
    .remove(ids.flatMap((id) => [`${id}.webp`, `${id}-head.webp`]));
  if (removed.error) throw removed.error;
  const deleted = await supabase.from("order_generation_history").delete().in("id", ids);
  if (deleted.error) throw deleted.error;
}

export function createGenerationHistory(supabase: Client, orderId: string, pageNumber: number | null) {
  const runId = randomUUID();
  return async (event: {
    stage: string; attempt: number; outcome: string; reason?: string;
    angle?: HeadAngle | null; image?: Buffer; head?: Buffer | null;
  }) => {
    const id = randomUUID();
    try {
      const row = await supabase.from("order_generation_history").insert({
        id, order_id: orderId, run_id: runId, page_number: pageNumber,
        attempt: event.attempt, stage: event.stage, outcome: event.outcome,
        reason: event.reason?.slice(0, 800) ?? null,
        model: NANO_BANANA_2_MODEL, prompt_version: QUALITY_PROMPT_VERSION,
        reference_angle: event.angle ?? null,
      });
      if (row.error) throw row.error;
      async function save(buffer: Buffer | null | undefined, suffix: string, width: number) {
        if (!buffer) return false;
        const webp = await sharp(buffer).resize({ width, withoutEnlargement: true }).webp({ quality: 79 }).toBuffer();
        const { error } = await supabase.storage.from(HISTORY_BUCKET)
          .upload(`${id}${suffix}.webp`, webp, { contentType: "image/webp" });
        return !error;
      }
      const [image_saved, head_saved] = await Promise.all([
        save(event.image, "", 1300), save(event.head, "-head", 900),
      ]);
      if (image_saved || head_saved) {
        const result = await supabase.from("order_generation_history").update({ image_saved, head_saved }).eq("id", id);
        if (result.error) throw result.error;
      }
    } catch {
      console.warn("[generation-history] Could not save attempt", runId, event.stage);
    }
  };
}
