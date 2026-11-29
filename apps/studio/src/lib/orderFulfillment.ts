import { sendCustomerBookEmail } from "@/lib/email";
import { createServerClient } from "@/lib/supabase/server";
import type { FulfillmentJob } from "@/lib/supabase/types";

type Client = ReturnType<typeof createServerClient>;

async function runJob(supabase: Client, job: FulfillmentJob) {
  const { data, error } = await supabase.from("orders")
    .select("status, pdf_url, hero_name, contact_email, stories(title)")
    .eq("id", job.order_id).single();
  if (error || !data) throw new Error("Could not load the order");
  const order = data as unknown as {
    status: string; pdf_url: string | null; hero_name: string;
    contact_email: string | null; stories: { title: string } | null;
  };

  if (job.kind === "generate") {
    if (["pdf_ready", "sent_to_print", "shipped", "delivered"].includes(order.status) && order.pdf_url) return;
    if (!["paid", "generating", "preview_ready", "pdf_ready"].includes(order.status)) {
      throw new Error("Order is not eligible for generation");
    }
    const { startPageGeneration, generateOrderPdf } = await import("@/app/orders/generate/actions");
    if (order.status === "paid" || order.status === "generating") {
      await startPageGeneration(job.order_id, order.status === "generating");
      const latest = await supabase.from("orders").select("status").eq("id", job.order_id).single();
      if (latest.error || latest.data.status !== "preview_ready") {
        throw new Error("Book generation is incomplete");
      }
    }
    await generateOrderPdf(job.order_id);
    return;
  }

  if (!order.contact_email) throw new Error("Order has no recipient");
  if (job.kind === "pdf_email" && (!order.pdf_url ||
    !["pdf_ready", "sent_to_print", "shipped", "delivered"].includes(order.status))) {
    throw new Error("The final PDF is not available");
  }
  await sendCustomerBookEmail({
    to: order.contact_email,
    heroName: order.hero_name,
    bookTitle: order.stories?.title.replaceAll("{{hero_name}}", () => order.hero_name) ?? "your book",
    orderId: job.order_id,
    kind: job.kind,
    jobId: job.id,
  });
}

export async function processFulfillmentJob(kind: FulfillmentJob["kind"], orderId?: string) {
  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("claim_order_fulfillment_job", {
    p_kind: kind, ...(orderId ? { p_order_id: orderId } : {}),
  });
  if (error) throw new Error(`Could not claim ${kind} job: ${error.message}`);
  const claimedJob = data?.[0];
  if (!claimedJob) return false;
  const job = claimedJob;

  async function updateOwnedJob(values: Partial<FulfillmentJob>) {
    const { error: updateError } = await supabase.from("order_fulfillment_jobs").update(values)
      .eq("id", job.id).eq("attempts", job.attempts)
      .is("completed_at", null).is("failed_at", null);
    if (updateError) throw new Error(`Could not update fulfillment job: ${updateError.message}`);
  }

  const heartbeat = setInterval(() => {
    void updateOwnedJob({ lease_until: new Date(Date.now() + 10 * 60_000).toISOString() })
      .catch(() => console.error(`[fulfillment] Lease renewal failed for ${job.id}`));
  }, 60_000);

  try {
    await runJob(supabase, job);
    await updateOwnedJob({ completed_at: new Date().toISOString(), lease_until: null, last_error: null });
  } catch (failure) {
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

export async function runFulfillmentJobs(orderId?: string) {
  async function drainEmails(kind: "receipt" | "pdf_email") {
    for (let i = 0; i < (orderId ? 1 : 10); i++) {
      if (!await processFulfillmentJob(kind, orderId)) return;
    }
  }

  await Promise.all([
    drainEmails("receipt").then(() => drainEmails("pdf_email")),
    processFulfillmentJob("generate", orderId).then((worked) => {
      if (worked && orderId) return processFulfillmentJob("pdf_email", orderId);
    }),
  ]);
}
