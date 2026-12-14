"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { randomUUID } from "node:crypto";
import { canSelectHistoryAttempt, FULL_IMAGE_SUFFIX, HISTORY_BUCKET, historyCutoff } from "@/lib/generationHistory";
import { signAsset } from "@/lib/supabase/assets";
import { compositeTextOntoImage, resolveFontPath } from "@/lib/composite";
import { personalizeText } from "@/lib/personalize";
import { DEFAULT_TEXT_STYLE, type TextStyle } from "@/lib/supabase/types";

async function studioUnlocked() {
  const password = process.env.SITE_PASSWORD;
  return !!password && (await cookies()).get("flippingsmiles_unlocked")?.value === password;
}

export async function saveAttemptFeedback(orderId: string, attemptId: string, form: FormData) {
  if (!await studioUnlocked()) throw new Error("Unlock Studio to save feedback.");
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


export async function selectOrderPageAttempt(orderId: string, attemptId: string, form: FormData) {
  if (!await studioUnlocked()) return { error: "Unlock Studio to select a saved attempt." };
  if (form.get("approve") !== "on") return { error: "Confirm that you reviewed this artwork." };

  const supabase = createServerClient();
  const { data: attempt, error: attemptError } = await supabase.from("order_generation_history")
    .select("id, page_number, image_saved, full_image_saved")
    .eq("id", attemptId).eq("order_id", orderId).gte("created_at", historyCutoff()).maybeSingle();
  if (attemptError || !attempt || attempt.page_number === null || !canSelectHistoryAttempt(attempt)) {
    return { error: "This attempt no longer has a saved scene." };
  }
  const allowArchive = form.get("allowArchive") === "on";
  if (!attempt.full_image_saved && !allowArchive) {
    return { error: "Confirm that you want to use the lower-resolution archive." };
  }

  const [orderResult, pageResult] = await Promise.all([
    supabase.from("orders")
      .select("story_id, hero_name, gender, status, archived, gelato_order_id, stories(layout_type,text_style)")
      .eq("id", orderId).maybeSingle(),
    supabase.from("order_pages").select("id,image_url,generation_status,selected_attempt_id")
      .eq("order_id", orderId).eq("page_number", attempt.page_number).maybeSingle(),
  ]);
  const order = orderResult.data as (NonNullable<typeof orderResult.data> & {
    stories: { layout_type: string | null; text_style: TextStyle | null } | null;
  }) | null;
  const page = pageResult.data;
  if (orderResult.error || pageResult.error || !order?.stories || !page) return { error: "This order page could not be loaded." };
  if (order.archived || order.gelato_order_id || !["paid", "generating", "preview_ready", "pdf_ready"].includes(order.status)) {
    return { error: "Artwork can only be replaced before an order has been sent to print." };
  }
  if (!["pending", "failed", "done"].includes(page.generation_status)) {
    return { error: "This page is still generating. Refresh when it finishes." };
  }
  if (page.selected_attempt_id === attemptId) return { ok: true };

  const { data: scene, error: downloadError } = await supabase.storage.from(HISTORY_BUCKET)
    .download(`${attempt.id}${attempt.full_image_saved ? FULL_IMAGE_SUFFIX : ""}.webp`);
  if (downloadError || !scene) return { error: "The saved scene could not be downloaded." };

  const basePath = `order-pages/${page.id}/selected-${attempt.id}-${randomUUID()}`;
  const imagePath = `${basePath}.webp`;
  const assets = supabase.storage.from("assets");
  const uploaded: string[] = [];
  let textImagePath: string | null = null;
  try {
    const { error: uploadError } = await assets.upload(imagePath, scene, { contentType: "image/webp" });
    if (uploadError) return { error: "The saved scene could not be copied into the order." };
    uploaded.push(imagePath);

    if (!order.stories.layout_type || order.stories.layout_type === "overlay_bottom") {
      const { data: storyPage, error: storyPageError } = await supabase.from("story_pages")
        .select("text,vertical_align").eq("story_id", order.story_id).eq("page_number", attempt.page_number).single();
      if (storyPageError || !storyPage) throw new Error("Missing story page");
      const style = order.stories.text_style ?? DEFAULT_TEXT_STYLE;
      const output = await compositeTextOntoImage(await signAsset(supabase, imagePath),
        personalizeText(storyPage.text, order.hero_name, order.gender), style,
        await resolveFontPath(style.fontFamily), storyPage.vertical_align ?? "bottom");
      textImagePath = `${basePath}-text.webp`;
      const { error: textError } = await assets.upload(textImagePath, output, { contentType: "image/webp" });
      if (textError) throw new Error("Could not save the page text");
      uploaded.push(textImagePath);
    }
  } catch {
    if (uploaded.length) await assets.remove(uploaded);
    return { error: "The page could not be prepared. Your current artwork is still selected." };
  }

  const { data: selected, error } = await supabase.rpc("select_order_page_attempt", {
    p_order_id: orderId, p_attempt_id: attemptId, p_page_id: page.id,
    p_expected_image: page.image_url, p_expected_status: page.generation_status,
    p_image_path: imagePath, p_text_image_path: textImagePath, p_allow_archive: allowArchive,
  });
  if (error) return { error: "Studio could not confirm the selection. Refresh the order before trying again." };
  if (!selected) {
    await assets.remove(uploaded);
    return { error: "The order changed, or generation or print review is still active. Refresh and check the order." };
  }
  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath(`/orders/${orderId}/history`);
  return { ok: true };
}
