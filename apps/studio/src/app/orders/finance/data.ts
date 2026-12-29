import { createServerClient } from "@/lib/supabase/server";
import { getGelatoOrderCost, type GelatoOrderCost } from "@/lib/gelato";
import { estimateCallCost } from "@/lib/geminiPricing";
import { readStripePayment } from "@/lib/stripeFinance";
import { allocateCents, estimateStripeFee, type BookMargin } from "@/lib/bookFinance";

type PaidBook = {
  id: string;
  amount_usd: number;
  stripe_payment_intent_id: string;
  gelato_order_id: string | null;
  stories: { title: string } | null;
  characters: { is_default: boolean } | null;
};
type ReceiptJob = { created_at: string; orders: PaidBook };

type GeminiCost = { order_id: string | null; estimated_cost_usd: number };
type FinanceBook = BookMargin & {
  id: string;
  title: string;
  paidAt: string;
  printNote: string;
  stripeNote: string | null;
};

const avatarUsd = ["character_cartoon", "character_sheet", "character_head_sheet"]
  .reduce((sum, call) => sum + estimateCallCost(call), 0);
const cents = (usd: number) => Math.round(usd * 100);

async function readPages<T>(query: (from: number, to: number) => PromiseLike<{
  data: T[] | null;
  error: unknown;
}>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999);
    if (error || !data) throw new Error("Could not load finance records");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function inBatches<T, R>(items: T[], action: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let from = 0; from < items.length; from += 8) {
    results.push(...await Promise.all(items.slice(from, from + 8).map(action)));
  }
  return results;
}

function printNote(receipt: GelatoOrderCost | undefined) {
  if (!receipt) return "Awaiting print submission";
  if (receipt.cost !== null) return receipt.currency === "USD" ? "Receipt" : `Receipt in ${receipt.currency}`;
  switch (receipt.reason) {
    case "missing_key": return "Gelato key missing";
    case "unauthorized": return "Gelato rejected Studio’s credentials";
    case "no_receipt": return "Awaiting Gelato receipt";
    case "unavailable": return "Gelato receipt unavailable";
  }
}

export async function loadBookFinance(start: string, end: string) {
  const supabase = createServerClient();
  const [jobs, monthCalls] = await Promise.all([
    readPages((from, to) => supabase.from("order_fulfillment_jobs")
      .select("created_at, orders!inner(id, amount_usd, stripe_payment_intent_id, gelato_order_id, stories(title), characters(is_default))")
      .eq("kind", "receipt").not("orders.stripe_payment_intent_id", "is", null)
      .gte("created_at", start).lt("created_at", end).order("id").range(from, to)
      .returns<ReceiptJob[]>()),
    readPages((from, to) => supabase.from("gemini_call_log").select("order_id, estimated_cost_usd")
      .gte("created_at", start).lt("created_at", end).order("id").range(from, to)
      .returns<GeminiCost[]>()),
  ]);

  const payments = new Map<string, ReceiptJob[]>();
  for (const job of jobs) {
    const paymentId = job.orders.stripe_payment_intent_id;
    const group = payments.get(paymentId) ?? [];
    group.push(job);
    payments.set(paymentId, group);
  }

  const paymentResults = await inBatches([...payments], async ([id, group]) => {
    const allocations = group.map((job) => cents(Number(job.orders.amount_usd)));
    const gross = allocations.reduce((sum, amount) => sum + amount, 0);
    const payment = await readStripePayment(id, gross);
    return { group, allocations, gross, payment };
  });
  const included = paymentResults.filter(({ payment }) => payment.kind !== "exclude");
  const includedOrders = included.flatMap(({ group }) => group.map(({ orders }) => orders));
  const bookIds = new Set(includedOrders.map((order) => order.id));
  const gelatoOrders = new Map<string, PaidBook[]>();
  for (const book of includedOrders) {
    if (!book.gelato_order_id) continue;
    const group = gelatoOrders.get(book.gelato_order_id) ?? [];
    group.push(book);
    gelatoOrders.set(book.gelato_order_id, group);
  }
  const [gelatoResults, bookCalls] = await Promise.all([
    inBatches([...gelatoOrders], async ([id, group]) => ({ group, receipt: await getGelatoOrderCost(id) })),
    inBatches([...bookIds], (id) => readPages((from, to) => supabase.from("gemini_call_log")
      .select("order_id, estimated_cost_usd").eq("order_id", id).order("id").range(from, to))),
  ]);

  const printCosts = new Map<string, { cost: number | null; note: string }>();
  for (const { group, receipt } of gelatoResults) {
    const note = printNote(receipt);
    const shares = receipt.cost !== null && receipt.currency === "USD"
      ? allocateCents(cents(receipt.cost), group.map((book) => cents(Number(book.amount_usd))))
      : [];
    group.forEach((book, index) => printCosts.set(book.id, { cost: shares[index] ?? null, note }));
  }

  const aiByBook = new Map<string, number>();
  for (const call of bookCalls.flat()) {
    if (call.order_id) {
      aiByBook.set(call.order_id, (aiByBook.get(call.order_id) ?? 0) + Number(call.estimated_cost_usd));
    }
  }

  const books: FinanceBook[] = [];
  let verifiedCheckouts = 0;
  let unverifiedCheckouts = 0;
  let fullyRefundedCheckouts = 0;
  for (const { group, allocations, gross, payment } of included) {
    const fee = allocateCents(payment.kind === "verified" ? payment.fee : estimateStripeFee(gross), allocations);
    const refund = payment.kind === "verified" ? allocateCents(payment.refund, allocations) : [];
    if (payment.kind === "verified" && gross === payment.refund) fullyRefundedCheckouts++;
    else if (payment.kind === "verified") verifiedCheckouts++;
    else unverifiedCheckouts++;
    group.forEach(({ orders: book, created_at }, index) => {
      const print = printCosts.get(book.id);
      const ai = aiByBook.get(book.id);
      books.push({
        id: book.id,
        title: book.stories?.title.replaceAll("{{hero_name}}", "Your child") ?? "Personalized book",
        paidAt: created_at,
        gross: allocations[index],
        fee: fee[index],
        refund: refund[index] ?? null,
        print: print?.cost ?? null,
        printNote: print?.note ?? printNote(undefined),
        ai: ai === undefined ? null : cents(ai + (book.characters?.is_default === false ? avatarUsd : 0)),
        stripeNote: payment.kind === "unverified" ? payment.reason : null,
      });
    });
  }

  const ai = { paidBooks: 0, otherBooks: 0, unlinked: 0 };
  for (const call of monthCalls) {
    const group = !call.order_id ? "unlinked" : bookIds.has(call.order_id) ? "paidBooks" : "otherBooks";
    ai[group] += Number(call.estimated_cost_usd);
  }
  return {
    books: books.sort((a, b) => b.paidAt.localeCompare(a.paidAt)),
    verifiedCheckouts, unverifiedCheckouts, fullyRefundedCheckouts,
    excludedCheckouts: paymentResults.length - included.length,
    ai: {
      total: cents(ai.paidBooks + ai.otherBooks + ai.unlinked),
      paidBooks: cents(ai.paidBooks),
      otherBooks: cents(ai.otherBooks),
      unlinked: cents(ai.unlinked),
    },
  };
}
