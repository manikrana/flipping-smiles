"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { historyCutoff } from "@/lib/generationHistory";

export async function saveAttemptFeedback(orderId: string, attemptId: string, form: FormData) {
  const password = process.env.SITE_PASSWORD;
  if (!password || (await cookies()).get("flippingsmiles_unlocked")?.value !== password) {
    throw new Error("Unlock Studio to save feedback.");
  }
  const label = form.get("label");
  if (label !== "" && label !== "looks_good" && label !== "hair" && label !== "anatomy" && label !== "other") {
    throw new Error("Invalid feedback label.");
  }
  const { data, error } = await createServerClient().from("order_generation_history")
    .update({ reviewer_label: label || null, reviewed_at: label ? new Date().toISOString() : null })
    .eq("id", attemptId).eq("order_id", orderId).gte("created_at", historyCutoff()).select("id").maybeSingle();
  if (error || !data) throw new Error("Feedback could not be saved.");
  revalidatePath(`/orders/${orderId}/history`);
}
