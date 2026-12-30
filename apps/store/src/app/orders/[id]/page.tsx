import { personalizeText } from "@/lib/personalize";
import { MagicTitle } from "@/components/MagicTitle";
import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PreviewGenerator } from "./PreviewGenerator";
import { WizardProgress } from "@/components/WizardProgress";
import { DEFAULT_TEXT_STYLE, DEFAULT_TEXT_PANEL_BG, type LayoutType, type TextStyle, type TextPanelBg } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

const SHIPPING_STATUS_COPY: Record<string, string> = {
  sent_to_print: "Your book is being printed",
  shipped: "Your book has shipped",
  delivered: "Your book has been delivered",
};

const PREVIEW_PAGE_COUNT = 3;

// Paid but not yet printing: the page used to look like an unpaid preview
// (step 2, regenerate buttons, "Checkout" again).
function paidStatusCopy(status: string, hero: string): string | null {
  if (status === "pdf_ready") return `We're reviewing ${hero}'s book. We'll email your PDF once the hardcover is sent to print.`;
  if (["paid", "generating", "preview_ready"].includes(status)) return `Order confirmed! We're creating ${hero}'s book and will email your PDF once the hardcover is sent to print.`;
  return null;
}

export default async function OrderConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = createServerClient();

  const { data: order, error } = await supabase
    .from("orders")
    .select("*, stories(id, title, slug, price_usd, cover_image_url, layout_type, text_style, text_panel_bg)")
    .eq("id", id)
    .single();

  if (error || !order) notFound();

  const story = order.stories as unknown as {
    id: string;
    title: string;
    slug: string;
    price_usd: number;
    cover_image_url: string | null;
    layout_type: LayoutType;
    text_style: TextStyle | null;
    text_panel_bg: TextPanelBg | null;
  };
  const textStyle = { ...DEFAULT_TEXT_STYLE, ...(story.text_style ?? {}) };
  const textPanelBg = story.text_panel_bg ?? DEFAULT_TEXT_PANEL_BG;

  // Text is never baked into the scene art itself except for overlay_bottom
  // layout (order_pages.text_image_url, composited server-side with the real
  // hero name) -- split/spread layouts render it live from story_pages.text,
  // same as apps/studio's admin order preview, so it has to be fetched and
  // matched up by page_number here too.
  const previewQuery = supabase
    .from("order_pages")
    .select("page_number, image_url, text_image_url, generation_status")
    .eq("order_id", id)
    .order("page_number", { ascending: true })
    .limit(PREVIEW_PAGE_COUNT);
  const canGenerate = order.status === "pending_payment";
  const { data: orderPages, error: previewError } = await (canGenerate
    ? previewQuery : previewQuery.eq("generation_status", "done"));
  if (previewError) throw previewError;

  const { count: totalPages } = await supabase
    .from("story_pages").select("id", { count: "exact", head: true }).eq("story_id", story.id);

  const previewPages = orderPages ?? [];
  const pageNumbers = previewPages.map((p) => p.page_number);
  const { data: storyPages } = pageNumbers.length > 0
    ? await supabase
        .from("story_pages")
        .select("page_number, text, text_bg_url, vertical_align")
        .eq("story_id", story.id)
        .in("page_number", pageNumbers)
    : { data: [] as { page_number: number; text: string; text_bg_url: string | null; vertical_align: "top" | "center" | "bottom" | null }[] };
  const storyPageByNum = Object.fromEntries((storyPages ?? []).map((p) => [p.page_number, p]));

  const imagePaths = previewPages.flatMap((p) => [p.image_url, p.text_image_url]).filter((p): p is string => !!p);
  const textBgPaths = (storyPages ?? []).map((p) => p.text_bg_url).filter((p): p is string => !!p);
  const signedMap = await signAssets(supabase, [...imagePaths, ...textBgPaths]);

  // Anything past pending_payment has been paid for.
  const purchased = order.status !== "pending_payment" && order.status !== "canceled";

  const existingPages = previewPages
    .filter((page) => canGenerate || page.image_url)
    .map((p) => {
      const sp = storyPageByNum[p.page_number];
      return {
        pageNumber: p.page_number,
        status: p.generation_status,
        imageUrl: p.image_url ? (signedMap[p.image_url] ?? p.image_url) : null,
        textImageUrl: p.text_image_url ? (signedMap[p.text_image_url] ?? p.text_image_url) : null,
        // Full personalization (name + pronouns): reloading this page used to
        // show raw {{hero_his}}/{{hero_he}} tokens because only the name was swapped.
        text: personalizeText(sp?.text ?? "", order.hero_name, order.gender === "girl" ? "girl" : "boy"),
        textBgUrl: sp?.text_bg_url ? (signedMap[sp.text_bg_url] ?? sp.text_bg_url) : null,
        verticalAlign: sp?.vertical_align ?? "bottom",
      };
    });

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-brand-100 via-accent-100 to-cream">
      {/* overflow-hidden isolated to this layer only -- it breaks position:sticky on ancestors */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-40 -right-32 w-96 h-96 rounded-full bg-brand-400/35 blur-3xl" />
        <div className="absolute bottom-0 -left-32 w-96 h-96 rounded-full bg-accent-400/30 blur-3xl" />
      </div>
      {/* Top bar -- floating inset pill, matching the nav's treatment */}
      <div className="sticky top-20 z-10 px-4">
        <div className="max-w-6xl mx-auto glass rounded-full px-6 py-3 flex items-center justify-between">
          <Link href={`/books/${story.slug}`} className="text-sm text-ink/40 hover:text-ink transition-colors flex items-center gap-1 shrink-0">
            ← Back to book
          </Link>
          <WizardProgress current={purchased ? 4 : 2} />
          {/* Spacer keeps the steps centered now that the raw order-id fragment is gone
              (customers see their order number on the confirmation page). */}
          <span className="hidden sm:inline w-[6.5rem] shrink-0" aria-hidden />
        </div>
      </div>

      <div className="relative max-w-lg mx-auto px-6 pt-24 pb-20">
        {/* Header: the personalized book title is the headline (it was a small grey
            line that slid under the sticky step bar); scroll-mt keeps it clear of
            the bar when the page scrolls to it. */}
        <div className="text-center mb-8 scroll-mt-40">
          <MagicTitle
            kicker={
              <p className="relative text-sm font-semibold uppercase tracking-wide text-brand-600 mb-2">
                {purchased ? `${order.hero_name}'s book` : existingPages.some((page) => page.imageUrl) ? `A sneak peek of ${order.hero_name}'s book` : `${order.hero_name}'s preview`}
              </p>
            }
          >
            {story.title.replace(/{{hero_name}}/g, order.hero_name)}
          </MagicTitle>
        </div>

        {!SHIPPING_STATUS_COPY[order.status] && paidStatusCopy(order.status, order.hero_name) && (
          <div className="glass rounded-3xl p-5 mb-6 text-center">
            <p className="font-semibold text-ink">{paidStatusCopy(order.status, order.hero_name)}</p>
          </div>
        )}

        {SHIPPING_STATUS_COPY[order.status] && (
          <div className="glass rounded-3xl p-5 mb-6 flex items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-ink">{SHIPPING_STATUS_COPY[order.status]}</p>
              {order.tracking_number && (
                <p className="text-xs text-ink/50 mt-1">
                  {order.carrier_name ? `${order.carrier_name} — ` : ""}
                  <span className="font-mono">{order.tracking_number}</span>
                </p>
              )}
            </div>
            {order.tracking_url && (
              <a
                href={order.tracking_url}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-sm font-semibold text-brand-600 hover:text-brand-700 underline underline-offset-2"
              >
                Track package →
              </a>
            )}
          </div>
        )}

        <PreviewGenerator
          orderId={id}
          existingPages={existingPages}
          canGenerate={canGenerate}
          totalPages={totalPages ?? 0}
          priceUsd={story.price_usd}
          heroName={order.hero_name}
          bookSlug={story.slug}
          layoutType={story.layout_type}
          textStyle={textStyle}
          textPanelBg={textPanelBg}
        />
      </div>
    </div>
  );
}
