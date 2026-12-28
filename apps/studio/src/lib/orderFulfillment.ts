import { sendAdminFulfillmentEmail, sendCustomerBookEmail } from "@/lib/email";
import { formatOrderDeliveryEstimate, getOrderExpressUpgrade, type BookShippingQuote } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import type { AdminFulfillmentJobKind, FulfillmentJob } from "@/lib/supabase/types";
import { getStripeDelivery } from "@/lib/stripeDelivery";
import { pruneGenerationHistory } from "@/lib/generationHistory";
import { GenerationLeaseLost, renewGenerationLease, type GenerationLease } from "@/lib/generationLease";

type Client = ReturnType<typeof createServerClient>;
const ADMIN_JOB_KINDS = [
  "admin_print_review", "admin_receipt_failed", "admin_generate_failed",
  "admin_pdf_email_failed", "admin_print_failed",
] satisfies AdminFulfillmentJobKind[];

async function runJob(supabase: Client, job: FulfillmentJob, lease?: GenerationLease) {
  const { data, error } = await supabase.from("orders")
    .select("status, pdf_url, gelato_order_id, hero_name, contact_email, delivery_details_in_stripe, archived, shipping_quote, stories(title)")
    .eq("id", job.order_id).single();
  if (error || !data) throw new Error("Could not load the order");
  const order = data as unknown as {
    status: string; pdf_url: string | null; gelato_order_id: string | null; hero_name: string;
    contact_email: string | null; stories: { title: string } | null;
    delivery_details_in_stripe: boolean;
    archived: boolean;
    shipping_quote: BookShippingQuote | null;
  };

  if (job.kind === "generate") {
    if (["pdf_ready", "sent_to_print", "shipped", "delivered"].includes(order.status) && order.pdf_url) return;
    if (!["paid", "generating", "preview_ready", "pdf_ready"].includes(order.status)) {
      throw new Error("Order is not eligible for generation");
    }
    const { startPageGeneration, generateOrderPdf } = await import("@/app/orders/generate/actions");
    if (["paid", "generating", "preview_ready"].includes(order.status)) {
      await startPageGeneration(job.order_id, true, lease);
      const latest = await supabase.from("orders").select("status").eq("id", job.order_id).single();
      if (latest.error || latest.data.status !== "preview_ready") {
        throw new Error("Book generation is incomplete");
      }
    }
    await generateOrderPdf(job.order_id, false, lease);
    return;
  }

  if (job.kind !== "receipt" && job.kind !== "pdf_email") {
    if (order.archived) return;
    if (job.kind === "admin_print_review" && (order.status !== "pdf_ready" || !order.pdf_url)) return;
    if (job.kind === "admin_print_failed" && order.status !== "pdf_ready") return;
    if (job.kind === "admin_generate_failed" && order.pdf_url &&
        ["pdf_ready", "sent_to_print", "shipped", "delivered"].includes(order.status)) return;
    await sendAdminFulfillmentEmail({ kind: job.kind, orderId: job.order_id, jobId: job.id });
    return;
  }

  if (job.kind === "pdf_email" && (order.pdf_url !== `order-pdfs/${job.order_id}/book.pdf` ||
    !order.gelato_order_id?.trim() || !["sent_to_print", "shipped", "delivered"].includes(order.status))) {
    throw new Error("The PDF is awaiting confirmed print submission");
  }
  const email = order.delivery_details_in_stripe
    ? (await getStripeDelivery(job.order_id, "email")).email : order.contact_email;
  if (!email) throw new Error("Order has no recipient");
  const upgrade = job.kind === "pdf_email" ? getOrderExpressUpgrade(order.shipping_quote) : null;
  await sendCustomerBookEmail({
    to: email,
    heroName: order.hero_name,
    bookTitle: order.stories?.title.replaceAll("{{hero_name}}", () => order.hero_name) ?? "your book",
    deliveryEstimate: upgrade ? upgrade.estimate : formatOrderDeliveryEstimate(order.shipping_quote),
    expressUpgrade: !!upgrade,
    orderId: job.order_id,
    kind: job.kind,
    jobId: job.id,
  });
}

export async function processFulfillmentJob(kind: FulfillmentJob["kind"], orderId?: string, dedicated = false) {
  const supabase = createServerClient();
  const { data, error } = dedicated
    ? await supabase.rpc("claim_order_generation_job", {})
    : await supabase.rpc("claim_order_fulfillment_job", {
      p_kind: kind, ...(orderId ? { p_order_id: orderId } : {}),
    });
  if (error) throw new Error(`Could not claim ${kind} job: ${error.message}`);
  const claimedJob = data?.[0];
  if (!claimedJob) return false;
  const job = claimedJob;
  const lease = dedicated ? { jobId: job.id, attempt: job.attempts } : undefined;
  const startedAt = Date.now();
  const trace = {
    orderId: job.order_id,
    jobId: job.id,
    attempt: job.attempts,
    deploymentId: process.env.RAILWAY_DEPLOYMENT_ID,
    replicaId: process.env.RAILWAY_REPLICA_ID,
    pid: process.pid,
  };
  if (kind === "generate") console.info("[fulfillment] Generation job claimed", trace);

  async function updateOwnedJob(values: Partial<FulfillmentJob>) {
    const query = supabase.from("order_fulfillment_jobs")
      .update(values, kind === "generate" ? { count: "exact" } : undefined)
      .eq("id", job.id).eq("attempts", job.attempts)
      .is("completed_at", null).is("failed_at", null);
    const { count, error: updateError } = await (lease ? query.gt("lease_until", new Date().toISOString()) : query);
    if (updateError) throw new Error(`Could not update fulfillment job: ${updateError.message}`);
    return count === 1;
  }

  const heartbeat = setInterval(() => {
    const leaseUntil = new Date(Date.now() + 10 * 60_000).toISOString();
    const renewal = lease ? renewGenerationLease(supabase, lease)
      : updateOwnedJob({ lease_until: leaseUntil }).then((renewed) => renewed ? leaseUntil : null);
    void renewal.then((renewedUntil) => {
        if (kind !== "generate") return;
        if (!renewedUntil) {
          console.warn("[fulfillment] Generation lease no longer owned", trace);
          return;
        }
        console.info("[fulfillment] Generation heartbeat", {
          ...trace, leaseUntil: renewedUntil, elapsedMs: Date.now() - startedAt, rssBytes: process.memoryUsage.rss(),
        });
      })
      .catch(() => console.error("[fulfillment] Lease renewal failed", { ...trace, kind }));
  }, lease ? 15_000 : 60_000);

  try {
    await runJob(supabase, job, lease);
    const completed = await updateOwnedJob({ completed_at: new Date().toISOString(), lease_until: null, last_error: null });
    if (kind === "generate" && completed) console.info("[fulfillment] Generation job completed", {
      ...trace, elapsedMs: Date.now() - startedAt,
    });
  } catch (failure) {
    if (failure instanceof GenerationLeaseLost) {
      console.warn("[fulfillment] Generation lease no longer owned", trace);
      return true;
    }
    const message = failure instanceof Error ? failure.message : "Unknown fulfillment error";
    console.error(`[fulfillment] ${kind} job ${job.id} failed:`, message);
    // Keep retries inside Resend's idempotency window. Final failures need admin review.
    await updateOwnedJob({
      lease_until: null,
      available_at: new Date(Date.now() + 60_000 * 2 ** (job.attempts - 1)).toISOString(),
      failed_at: job.attempts >= 5 ? new Date().toISOString() : null,
      last_error: message.slice(0, 500),
    });
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

export async function runFulfillmentJobs(orderId?: string, generate = process.env.FULFILLMENT_DEDICATED_WORKER !== "true") {
  async function drainEmails(kind: Exclude<FulfillmentJob["kind"], "generate">) {
    for (let i = 0; i < (orderId ? 1 : 10); i++) {
      if (!await processFulfillmentJob(kind, orderId)) return;
    }
  }

  async function drainAdminEmails() {
    const results = await Promise.allSettled(ADMIN_JOB_KINDS.map(drainEmails));
    for (const result of results) {
      if (result.status === "rejected") console.error("[fulfillment] Could not process admin alerts", result.reason);
    }
  }

  await Promise.all([
    generate && !orderId
      ? pruneGenerationHistory(createServerClient()).catch(() => console.warn("[generation-history] Cleanup failed"))
      : undefined,
    drainEmails("receipt").then(() => drainEmails("pdf_email")).finally(drainAdminEmails),
    generate ? processFulfillmentJob("generate", orderId).finally(drainAdminEmails) : undefined,
  ]);
}
