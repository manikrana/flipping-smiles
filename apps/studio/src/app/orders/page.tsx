import { createServerClient } from "@/lib/supabase/server";
import { signAssets } from "@/lib/supabase/assets";
import Link from "next/link";
import { OrdersList, type OrderItem } from "./OrdersList";
import { RevenueWidget, type RevenueOrder } from "./RevenueWidget";
import { getGelatoOrderCost } from "@/lib/gelato";
import { estimateCallCost } from "@/lib/geminiPricing";
import { GenerationQueue, type QueueItem } from "./GenerationQueue";
import type { FulfillmentJob } from "@/lib/supabase/types";
import { isGelatoInnerPageCountSupported, type BookShippingQuote } from "@kitabee/core";

export const dynamic = "force-dynamic";

type RawOrder = {
  id: string;
  hero_name: string;
  language: string;
  status: string;
  amount_usd: number;
  gelato_order_id: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
  pdf_url: string | null;
  pdf_page_count: number | null;
  cover_quality: string | null;
  contact_email: string | null;
  stripe_payment_intent_id: string | null;
  delivery_details_in_stripe: boolean;
  shipping_quote: BookShippingQuote | null;
  shipping_address: { name?: string; address?: string; city?: string; zip?: string; state?: string; country?: string } | null;
  stories: { id: string; title: string } | null;
  characters: {
    cartoon_image_url: string | null;
    sheet_url: string | null;
    generation_status: string;
    is_default: boolean;
  } | null;
  order_pages: { generation_status: string; identity_verified: boolean | null }[];
  order_fulfillment_jobs: Pick<FulfillmentJob, "kind" | "available_at" | "lease_until" | "completed_at" | "failed_at">[];
};

const JOB_LABELS: Record<FulfillmentJob["kind"], string> = {
  generate: "Book generation",
  receipt: "Customer receipt",
  pdf_email: "Customer PDF email",
  admin_print_review: "Admin print-review email",
  admin_receipt_failed: "Admin receipt failure alert",
  admin_generate_failed: "Admin generation failure alert",
  admin_pdf_email_failed: "Admin PDF email failure alert",
  admin_print_failed: "Admin print submission alert",
};

function getQueueState(order: RawOrder, now: number) {
  const issues: string[] = [];
  if (order.archived) return { issues, readyForReview: false };

  const finalPdf = !!order.pdf_url &&
    ["pdf_ready", "sent_to_print", "shipped", "delivered"].includes(order.status);
  const overdue = now - 30 * 60_000;
  for (const job of order.order_fulfillment_jobs) {
    if (job.completed_at || (["generate", "admin_generate_failed"].includes(job.kind) && finalPdf) ||
        (["admin_print_review", "admin_print_failed"].includes(job.kind) && order.status !== "pdf_ready")) continue;
    const label = JOB_LABELS[job.kind];
    if (job.failed_at) {
      issues.push(job.kind === "generate"
        ? "Book generation ran out of retries. Check the pages and PDF export."
        : `${label} ran out of retries. Check Resend before resending.`);
    } else if (job.lease_until && Date.parse(job.lease_until) <= now) {
      issues.push(`${label} was interrupted and is awaiting retry. Check the fulfillment worker if it stays here.`);
    } else if (!job.lease_until && Date.parse(job.available_at) <= overdue) {
      issues.push(`${label} is overdue. Check the fulfillment worker.`);
    }
  }

  if (["paid", "generating", "preview_ready"].includes(order.status)) {
    const generation = order.order_fulfillment_jobs.find((job) => job.kind === "generate");
    if (order.status === "generating" && order.order_pages.some((page) => page.generation_status === "failed")) {
      issues.push("One or more pages failed generation. Open the order to review them.");
    }
    if ((!generation || generation.completed_at) && Date.parse(order.updated_at) <= overdue) {
      issues.push("The final PDF is missing and no generation job is pending. Check generation and export in Studio.");
    }
  }

  if (order.status !== "pdf_ready") return { issues, readyForReview: false };

  const printIssues: string[] = [];
  if (order.cover_quality && order.cover_quality !== "passed") {
    printIssues.push("The cover needs quality review before printing.");
  }
  if (!order.pdf_url) {
    printIssues.push("The final PDF is missing. Export it from the order.");
  } else if (order.pdf_page_count == null || !isGelatoInnerPageCountSupported(order.pdf_page_count)) {
    printIssues.push("The PDF page count is missing or unsupported by Gelato. Regenerate the PDF before printing.");
  }
  if (!order.order_pages.length || order.order_pages.some(
    (page) => page.generation_status !== "done" || page.identity_verified !== true,
  )) {
    printIssues.push("Page identity or wardrobe checks need review before printing.");
  }
  const shipping = order.shipping_address;
  if (order.delivery_details_in_stripe ? !order.stripe_payment_intent_id : (
    !shipping?.name || !shipping?.address || !shipping?.city || !shipping?.zip ||
    (["US", "CA", "AU"].includes(shipping.country ?? "US") && !shipping.state) || !order.contact_email?.trim()
  )) {
    printIssues.push("The shipping address or recipient email is incomplete.");
  }
  if (order.shipping_quote && order.pdf_page_count !== order.shipping_quote.innerPageCount) {
    printIssues.push("The final PDF differs from the page count used to quote shipping. Review before sending to print.");
  }
  if (order.order_fulfillment_jobs.some((job) => job.kind === "admin_print_failed")) {
    printIssues.push("Studio could not confirm print submission. Look up the order in Gelato before retrying.");
  }
  return { issues: [...issues, ...printIssues], readyForReview: printIssues.length === 0 };
}

function ReviewQueue({ title, items }: {
  title: string;
  items: { id: string; hero_name: string; issues: string[] }[];
}) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <h2 className="border-b border-gray-200 px-5 py-3 text-sm font-semibold">
        {title} <span className="ml-2 font-normal text-gray-500">{items.length}</span>
      </h2>
      <ul className="divide-y divide-gray-100">
        {items.map((item) => (
          <li key={item.id} className="px-5 py-3">
            <Link href={`/orders/${item.id}`} className="text-sm font-semibold text-purple-700 hover:underline">
              {item.hero_name} · {item.id.slice(0, 8).toUpperCase()}
            </Link>
            {item.issues.map((issue) => <p key={issue} className="mt-1 text-sm text-gray-600">{issue}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function OrdersPage() {
  const supabase = createServerClient();

  const { data: rawOrders, error } = await supabase
    .from("orders")
    .select(`
      id, hero_name, language, status, amount_usd, archived, created_at, updated_at,
      pdf_url, pdf_page_count, cover_quality, contact_email, shipping_address,
      stripe_payment_intent_id, delivery_details_in_stripe, shipping_quote, gelato_order_id,
      stories ( id, title ), characters ( cartoon_image_url, sheet_url, generation_status, is_default ),
      order_pages ( generation_status, identity_verified ),
      order_fulfillment_jobs ( kind, available_at, lease_until, completed_at, failed_at )
    `)
    .order("created_at", { ascending: false });

  if (error) {
    return <p className="text-red-500">Failed to load orders: {error.message}</p>;
  }

  const raw = (rawOrders ?? []) as unknown as RawOrder[];
  const now = Date.now();
  const review = raw.map((order) => ({ ...order, ...getQueueState(order, now) }));
  const manualGeneration = raw.filter((order) => order.status === "paid" && !order.archived &&
    !order.order_fulfillment_jobs.some((job) => job.kind === "generate" && !job.failed_at && !job.completed_at));

  // Sign cartoon thumbnails for the generation queue
  const cartoonPaths = manualGeneration.flatMap((order) =>
    order.characters?.cartoon_image_url ? [order.characters.cartoon_image_url] : []);
  const signedMap = await signAssets(supabase, cartoonPaths);

  const queue: QueueItem[] = manualGeneration
    .map((o) => ({
      id: o.id,
      hero_name: o.hero_name,
      story: o.stories,
      created_at: o.created_at,
      cartoon_ready: !!(o.characters?.is_default || (o.characters?.cartoon_image_url && o.characters.generation_status === "done")),
      cartoon_image_url: o.characters?.cartoon_image_url
        ? (signedMap[o.characters.cartoon_image_url] ?? null)
        : null,
    }));

  // Avatar thumbnails for the phone card layout (active orders only).
  const listAvatarPaths = raw.flatMap((o) => !o.archived && o.characters?.cartoon_image_url ? [o.characters.cartoon_image_url] : []);
  const listAvatars = await signAssets(supabase, listAvatarPaths);

  const orders: OrderItem[] = review.map((o) => ({
    id: o.id,
    hero_name: o.hero_name,
    language: o.language,
    status: o.status,
    amount_usd: o.amount_usd,
    archived: o.archived ?? false,
    created_at: o.created_at,
    story: o.stories,
    needs_attention: o.issues.length > 0,
    cartoon_url: o.characters?.cartoon_image_url ? (listAvatars[o.characters.cartoon_image_url] ?? null) : null,
  }));

  // Revenue counts only orders actually sent to Gelato. amount_usd is what
  // the customer paid for that book (after promo codes, including shipping).
  const sentToGelato = raw.filter((o) => !!o.gelato_order_id);
  const gelatoCosts = await Promise.all(sentToGelato.map((o) => getGelatoOrderCost(o.gelato_order_id!)));
  // Image-generation cost per order: every Gemini call logged against the
  // order (previews, pages, cover, judges, retries), paged past the 1000-row
  // API limit. The avatar and its sheets are made before the order exists, so
  // they aren't tagged with it -- add their standard estimate for photo
  // characters.
  const aiByOrder: Record<string, number> = {};
  const sentIds = sentToGelato.map((o) => o.id);
  for (let from = 0; sentIds.length > 0; from += 1000) {
    const { data: rows, error: logError } = await supabase
      .from("gemini_call_log")
      .select("order_id, estimated_cost_usd")
      .in("order_id", sentIds)
      .order("id")
      .range(from, from + 999);
    if (logError || !rows) break;
    for (const r of rows as { order_id: string; estimated_cost_usd: number | null }[]) {
      aiByOrder[r.order_id] = (aiByOrder[r.order_id] ?? 0) + Number(r.estimated_cost_usd ?? 0);
    }
    if (rows.length < 1000) break;
  }
  const AVATAR_ESTIMATE = estimateCallCost("character_cartoon") + estimateCallCost("character_sheet") + estimateCallCost("character_head_sheet");

  const revenueOrders: RevenueOrder[] = sentToGelato.map((o, i) => ({
    id: o.id,
    amount_usd: o.amount_usd,
    created_at: o.created_at,
    stripe_payment_intent_id: o.stripe_payment_intent_id ?? null,
    // Only USD receipts are counted; anything else is treated as unknown.
    ai_cost: (aiByOrder[o.id] ?? 0) + (o.characters && !o.characters.is_default ? AVATAR_ESTIMATE : 0),
    gelato_cost: gelatoCosts[i].cost !== null && (gelatoCosts[i].currency ?? "USD").toUpperCase() === "USD" ? gelatoCosts[i].cost : null,
  }));

  return (
    <div className="max-w-4xl space-y-8">
      <Link href="/orders/finance" className="inline-flex rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50">
        Book margins and monthly profit →
      </Link>
      <RevenueWidget orders={revenueOrders} />

      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Orders</h1>
        <p className="text-sm text-gray-400">{orders.length} total</p>
      </div>

      <ReviewQueue title="Action needed" items={review.filter((order) => order.issues.length > 0)} />
      <ReviewQueue title="Ready for print review" items={review.filter((order) => order.readyForReview)
        .map((order) => ({ ...order, issues: [] }))} />
      {queue.length > 0 && <GenerationQueue items={queue} />}

      <OrdersList orders={orders} />
    </div>
  );
}
