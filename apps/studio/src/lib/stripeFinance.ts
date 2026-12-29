type StripePayment =
  | { kind: "verified"; fee: number; refund: number }
  | { kind: "exclude" }
  | { kind: "unverified"; reason: string };

export async function readStripePayment(id: string, gross: number): Promise<StripePayment> {
  const key = process.env.STRIPE_FINANCE_READ_KEY?.trim();
  if (!key?.startsWith("rk_live_")) {
    return { kind: "unverified", reason: "Live read-only Stripe key not configured" };
  }
  try {
    const url = new URL("https://api.stripe.com/v1/payment_intents/" + encodeURIComponent(id));
    url.searchParams.set("expand[]", "latest_charge.balance_transaction");
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + key },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { kind: "unverified", reason: `Stripe returned HTTP ${response.status}` };
    const intent = await response.json() as {
      livemode: boolean;
      currency: string;
      status: string;
      amount_received: number;
      latest_charge: {
        disputed: boolean;
        amount_refunded: number;
        balance_transaction: { currency: string; fee: number } | null;
      } | null;
    };
    if (intent.livemode === false || intent.status !== "succeeded") return { kind: "exclude" };
    if (intent.amount_received !== gross || intent.currency !== "usd") {
      return { kind: "unverified", reason: "Stripe total differs from Studio" };
    }
    if (intent.latest_charge?.disputed) {
      return { kind: "unverified", reason: "Disputed payment needs reconciliation" };
    }
    const refund = intent.latest_charge?.amount_refunded;
    const balance = intent.latest_charge?.balance_transaction;
    if (balance?.currency !== "usd" || !Number.isSafeInteger(balance.fee) ||
        refund == null || !Number.isSafeInteger(refund) || refund < 0 || refund > gross) {
      return { kind: "unverified", reason: "Stripe fee or refund data unavailable" };
    }
    return { kind: "verified", fee: balance.fee, refund };
  } catch {
    return { kind: "unverified", reason: "Stripe data unavailable" };
  }
}
