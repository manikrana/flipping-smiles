import { getOrderExpressUpgrade } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageGenerator } from "../generate/PageGenerator";
import { OrderBookPreview } from "./OrderBookPreview";
import { CharacterPipeline } from "./CharacterPipeline";
import { signAssets, resolveStoragePath } from "@/lib/supabase/assets";
import { getCoverPreviewData } from "../../stories/book/actions";
import { OrderCostPanel } from "./OrderCostPanel";
import { OrderReviewInvitation } from "../ReviewInvitations";
import { approveOrderCover } from "./actions";
import type { StoryRow, StoryPageRow, OrderPageRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, string> = {
  pending_payment: "bg-yellow-100 text-yellow-700",
  paid:            "bg-blue-100 text-blue-700",
  generating:      "bg-purple-100 text-purple-700",
  preview_ready:   "bg-amber-100 text-amber-700",
  sent_to_print:   "bg-green-100 text-green-700",
  shipped:         "bg-green-200 text-green-800",
  delivered:       "bg-green-300 text-green-900",
};

export default async function OrderDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ invitationNotice?: string }>;
}) {
  const [{ id }, { invitationNotice }] = await Promise.all([params, searchParams]);
  const supabase = createServerClient();

  type OrderWithRelations = {
    id: string;
    hero_name: string;
    gender: string;
    language: string;
    status: string;
    stripe_payment_intent_id: string | null;
    gelato_order_id: string | null;
    amount_usd: number;
    dedication_text?: string | null;
    created_at: string;
    shipping_quote: import("@kitabee/core").BookShippingQuote | null;
    tracking_number: string | null;
    tracking_url: string | null;
    carrier_name: string | null;
    pdf_url: string | null;
    order_fulfillment_jobs: { kind: string }[];
    cover_image_url: string | null;
    cover_quality: import("@/lib/supabase/types").GenerationQuality | null;
    cover_manually_approved_at?: string | null;
    archived: boolean;
    stories: StoryRow & {
      story_pages: StoryPageRow[];
    } | null;
    characters: {
      id: string;
      source_image_url: string | null;
      cartoon_image_url: string | null;
      sheet_url: string | null;
      head_sheet_url: string | null;
      generation_status: "pending" | "processing" | "done" | "failed";
      is_default: boolean;
      default_gender: "boy" | "girl" | null;
    } | null;
    order_pages: OrderPageRow[];
  };

  const { data: rawOrder, error } = await supabase
    .from("orders")
    .select(`
      *,
      order_fulfillment_jobs ( kind ),
      stories (
        *, story_pages ( * )
      ),
      characters ( id, source_image_url, cartoon_image_url, sheet_url, head_sheet_url, generation_status, is_default, default_gender ),
      order_pages ( * )
    `)
    .eq("id", id)
    .single();

  if (error || !rawOrder) notFound();

  const order = rawOrder as unknown as OrderWithRelations;

  const { data: costCalls } = await supabase
    .from("gemini_call_log")
    .select("call_type, page_id, estimated_cost_usd")
    .eq("order_id", id);

  const story = order.stories;
  const storyPages = [...(story?.story_pages ?? [])].sort((a, b) => a.page_number - b.page_number);
  const orderPages = [...order.order_pages].sort((a, b) => a.page_number - b.page_number);

  // Every image reference on this page is a bare, private-bucket storage path
  // (or a legacy full URL) -- none of it renders as-is, it all needs signing
  // before it can be used as an <img src>.
  const rawPaths = new Set<string>();
  if (order.characters?.source_image_url) rawPaths.add(resolveStoragePath(order.characters.source_image_url));
  if (order.characters?.cartoon_image_url) rawPaths.add(resolveStoragePath(order.characters.cartoon_image_url));
  if (order.characters?.sheet_url) rawPaths.add(resolveStoragePath(order.characters.sheet_url));
  if (order.characters?.head_sheet_url) rawPaths.add(resolveStoragePath(order.characters.head_sheet_url));
  if (story?.cover_image_url) rawPaths.add(resolveStoragePath(story.cover_image_url));
  if (story?.brand_page_image_url) rawPaths.add(resolveStoragePath(story.brand_page_image_url));
  if (story?.end_page_image_url) rawPaths.add(resolveStoragePath(story.end_page_image_url));
  if (order.cover_image_url) rawPaths.add(resolveStoragePath(order.cover_image_url));
  if (order.pdf_url) rawPaths.add(resolveStoragePath(order.pdf_url));
  for (const sp of storyPages) {
    if (sp.image_url) rawPaths.add(resolveStoragePath(sp.image_url));
    if (sp.text_bg_url) rawPaths.add(resolveStoragePath(sp.text_bg_url));
  }
  for (const op of orderPages) {
    if (op.image_url) rawPaths.add(resolveStoragePath(op.image_url));
    if (op.text_image_url) rawPaths.add(resolveStoragePath(op.text_image_url));
  }
  const signedMap = await signAssets(supabase, [...rawPaths]);
  const sign = (url: string | null): string | null => (url ? (signedMap[resolveStoragePath(url)] ?? null) : null);

  const signedCharacter = order.characters && {
    ...order.characters,
    source_image_url: sign(order.characters.source_image_url),
    cartoon_image_url: sign(order.characters.cartoon_image_url),
    sheet_url: sign(order.characters.sheet_url),
    head_sheet_url: sign(order.characters.head_sheet_url),
  };
  const signedStory = story && { ...story, dedication_text: order.dedication_text ?? story.dedication_text, cover_image_url: sign(story.cover_image_url), brand_page_image_url: sign(story.brand_page_image_url), end_page_image_url: sign(story.end_page_image_url) };
  const signedStoryPages = storyPages.map((sp) => ({
    ...sp,
    image_url: sign(sp.image_url),
    text_bg_url: sign(sp.text_bg_url),
  }));
  const signedOrderPages = orderPages.map((op) => ({
    ...op,
    image_url: sign(op.image_url),
    text_image_url: sign(op.text_image_url),
  }));

  const showPreview = ["preview_ready", "sent_to_print", "shipped", "delivered"].includes(order.status)
    || orderPages.some((p) => p.image_url);

  // Personalized cover if generated yet, falling back to the story template --
  // matches generateOrderPdf's own fallback exactly.
  const signedSavedCoverUrl = sign(order.cover_image_url);
  const signedCoverUrl = signedSavedCoverUrl ?? sign(story?.cover_image_url ?? null);
  const approveCover = order.cover_quality === "review" && !order.archived && !order.gelato_order_id &&
    ["paid", "preview_ready", "pdf_ready"].includes(order.status) && !order.order_fulfillment_jobs.some((job) => job.kind === "admin_print_failed") &&
    order.cover_image_url && signedSavedCoverUrl ? approveOrderCover.bind(null, order.id, order.cover_image_url) : undefined;
  const coverPreviewData = story && showPreview ? await getCoverPreviewData(story.id) : null;

  const expressUpgrade = getOrderExpressUpgrade(order.shipping_quote);

  return (
    <div className="max-w-7xl space-y-6">
      {/* Header */}
      <div>
        <Link href="/orders" className="text-sm text-gray-400 hover:text-gray-600">← Orders</Link>
        <div className="flex flex-wrap items-start justify-between gap-2 mt-2">
          <div>
            <h1 className="text-xl md:text-2xl font-bold">
              {order.hero_name}
              <span className="text-gray-400 font-normal text-lg ml-2">· {story?.title?.replaceAll("{{hero_name}}", order.hero_name)}</span>
            </h1>
            <p className="text-xs text-gray-400 mt-1">
              <span className="font-semibold uppercase tracking-wide mr-1.5">Order ID</span>
              <span className="font-mono select-all break-all">{order.id}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-semibold">${order.amount_usd}</span>
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_BADGE[order.status] ?? "bg-gray-100 text-gray-600"}`}>
              {order.status.replace(/_/g, " ")}
            </span>
          </div>
        </div>
      </div>

      {/* Order meta */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap gap-4 md:gap-6 text-sm">
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Hero name</p>
          <p className="font-medium">{order.hero_name}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Language</p>
          <p className="font-medium uppercase">{order.language}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Ordered</p>
          <p className="font-medium">{new Date(order.created_at).toLocaleString()}</p>
        </div>
        {order.dedication_text && (
          <div className="max-w-xs">
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Customer&apos;s own dedication</p>
            <p className="font-medium whitespace-pre-line">{order.dedication_text}</p>
          </div>
        )}
        {signedCharacter?.source_image_url && (
          <div className="flex items-center gap-3">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Character photo</p>
              <img src={signedCharacter.source_image_url} alt="Character" className="w-12 h-12 rounded-full object-cover border border-gray-200" />
            </div>
          </div>
        )}
        {order.characters?.is_default && (
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Character</p>
            <p className="font-medium text-gray-500">Ready-made (no photo)</p>
          </div>
        )}
        {order.shipping_quote && (
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Shipping selected</p>
            <p className="font-medium capitalize">{order.shipping_quote.service} · {order.shipping_quote.methodName}</p>
            <p className="text-xs text-gray-500">${(order.shipping_quote.cents / 100).toFixed(2)} paid for shipping</p>
            {expressUpgrade && ["sent_to_print", "shipped", "delivered"].includes(order.status) && (
              <p className="mt-1 text-xs text-gray-500">
                Free Express upgrade · {expressUpgrade.methodName} ·
                ${(expressUpgrade.cents / 100).toFixed(2)} quoted by Gelato
              </p>
            )}
          </div>
        )}
        {order.tracking_number && (
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-0.5">Tracking</p>
            <p className="font-medium">
              {order.carrier_name ? `${order.carrier_name} — ` : ""}
              {order.tracking_url ? (
                <a href={order.tracking_url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline font-mono">
                  {order.tracking_number}
                </a>
              ) : (
                <span className="font-mono">{order.tracking_number}</span>
              )}
            </p>
          </div>
        )}
      </div>

      {order.gelato_order_id && order.stripe_payment_intent_id?.startsWith("pi_") &&
        (order.status === "shipped" || order.status === "delivered") && (
        <OrderReviewInvitation id={order.id} paymentIntentId={order.stripe_payment_intent_id}
          status={order.status} notice={invitationNotice} />
      )}

      {/* Gemini cost for this order */}
      {costCalls && costCalls.length > 0 && <OrderCostPanel calls={costCalls} />}

      {/* Character pipeline */}
      {signedCharacter && (
        <CharacterPipeline
          characterId={signedCharacter.id}
          sourceImageUrl={signedCharacter.source_image_url}
          cartoonImageUrl={signedCharacter.cartoon_image_url}
          sheetUrl={signedCharacter.sheet_url}
          headSheetUrl={signedCharacter.head_sheet_url}
          orderId={order.id}
          isDefault={signedCharacter.is_default}
        />
      )}

      {process.env.SITE_PASSWORD && (process.env.ORDER_GENERATION_QUALITY === "on" || order.cover_quality || orderPages.some((page) => page.generation_quality)) && (
        <Link href={`/orders/${id}/history`} className="inline-block text-sm font-semibold text-brand-700">
          Generation history
        </Link>
      )}

      {/* Generation panel — shown when not yet in preview */}
      {!showPreview && (
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Generate personalised pages</h2>
          <PageGenerator
            orderId={order.id}
            initialPages={signedOrderPages}
            cartoonReady={!!order.characters?.cartoon_image_url}
          />
        </div>
      )}

      {/* Book preview */}
      {signedStory && showPreview && (
        <div className="bg-white border border-gray-200 rounded-xl p-3 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-700">Book preview</h2>
            {orderPages.some((p) => p.generation_status === "processing") && (
              <span className="text-xs text-purple-600 flex items-center gap-1.5">
                <span className="w-3 h-3 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
                Still generating — refresh to see updates
              </span>
            )}
          </div>
          {order.status === "pdf_ready" && order.order_fulfillment_jobs.some((job) => job.kind === "admin_print_failed") && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Studio could not confirm the previous print submission. Search Gelato for order {order.id} before retrying.
            </p>
          )}
          <OrderBookPreview
            orderId={order.id}
            heroName={order.hero_name}
            gender={order.gender === "girl" ? "girl" : "boy"}
            orderStatus={order.status}
            standardShipping={order.shipping_quote?.service === "standard"}
            story={signedStory}
            storyPages={signedStoryPages}
            orderPages={signedOrderPages}
            pdfUrl={sign(order.pdf_url)}
            coverUrl={signedCoverUrl}
            coverQuality={order.cover_quality}
            coverManuallyApproved={Boolean(order.cover_manually_approved_at)}
            approveCover={approveCover}
            coverPreviewData={coverPreviewData}
          />
        </div>
      )}
    </div>
  );
}
