import { createServerClient } from "@/lib/supabase/server";
import { estimateCallCost } from "@/lib/geminiPricing";

// Every real Gemini API call this app makes gets logged here -- lets admins
// see actual call counts per page, per book, and over time (Analytics page)
// instead of only theoretical bounds. Logged at the orchestration layer
// (functions that already have supabase + story/page/order context), not
// inside the low-level lib/gemini.ts wrappers, so those wrappers' signatures
// stay untouched.
export type GeminiCallType =
  | "template_page_base"
  | "template_cover_base"
  | "template_cover_display"
  | "template_age_band_resize"
  | "template_character_count_judge"
  | "character_sheet"
  | "character_head_sheet"
  | "character_head_sheet_judge"
  | "character_source_hair_judge"
  | "character_cartoon"
  | "costumed_sheet_generate"
  | "costumed_sheet_judge"
  // Studio's "Test with an avatar" on a story page.
  | "page_test_fillin"
  | "page_sample_fillin"
  | "order_head_angle"
  | "order_hair_reference_judge"
  | "order_hair_judge"
  | "order_fillin_page"
  | "order_judge_page"
  | "order_wardrobe_judge_page"
  | "order_reverify_judge_page"
  | "order_zone_judge_page"
  | "order_preserve_judge_page"
  | "order_dupe_judge_page"
  | "order_stretch_confirmation_judge"
  | "order_anatomy_judge_page"
  | "order_fillin_cover"
  | "order_judge_cover"
  | "order_wardrobe_judge_cover"
  | "order_preserve_judge_cover"
  | "order_dupe_judge_cover"
  | "order_anatomy_judge_cover"
  | "order_rank_judge_page"
  | "order_rank_judge_cover"
  // Second-pass face refinement (lib/faceRefine.ts).
  | "order_face_detect_page"
  | "order_face_refine_page"
  | "order_face_detect_cover"
  | "order_face_refine_cover";

export async function logGeminiCall(
  supabase: ReturnType<typeof createServerClient>,
  params: { callType: GeminiCallType; storyId?: string | null; pageId?: string | null; orderId?: string | null }
): Promise<void> {
  try {
    await supabase.from("gemini_call_log").insert({
      call_type: params.callType,
      story_id: params.storyId ?? null,
      page_id: params.pageId ?? null,
      order_id: params.orderId ?? null,
      estimated_cost_usd: estimateCallCost(params.callType),
    });
  } catch (err) {
    // Never let logging failure block or fail actual generation.
    console.error("[gemini-log] failed to record call:", err);
  }
}
