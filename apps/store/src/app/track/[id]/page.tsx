import { formatOrderDeliveryEstimate, formatShippingDateRange, parseOrderId } from "@kitabee/core";
import type { Metadata } from "next";
import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Order status | Flipping Smiles",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const steps = [
  { label: "Order received", detail: "We’re personalizing your book. We’ll email you a private PDF link after we send your hardcover to print." },
  { label: "Book ready for print review", detail: "We’re reviewing your book before sending it to our print partner and emailing your PDF." },
  { label: "Sent to our print partner", detail: "We’ve submitted your hardcover for printing. Look for your PDF by email. We’ll send another update when it ships." },
  { label: "Shipped", detail: "Your hardcover is on its way." },
  { label: "Delivered", detail: "The carrier marked your hardcover as delivered." },
];

const stepByStatus = new Map([
  ["paid", 0], ["generating", 0], ["preview_ready", 0], ["pdf_ready", 1],
  ["sent_to_print", 2], ["shipped", 3], ["delivered", 4],
]);

export default async function OrderTrackingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseOrderId((await params).id);
  const result = id ? await createServerClient().from("orders")
    .select("status, shipping_quote, tracking_number, tracking_url, carrier_name")
    .eq("id", id).maybeSingle() : null;
  const order = result?.data;
  const step = order ? stepByStatus.get(order.status) : undefined;
  const estimate = order && step !== undefined && step < 3 ? formatOrderDeliveryEstimate(order.shipping_quote) : null;
  const upgrade = step !== undefined && step >= 2 ? order?.shipping_quote?.holidayUpgrade : null;
  const upgradedEstimate = upgrade && formatShippingDateRange(upgrade);
  const trackingUrl = order?.tracking_url && /^https?:\/\//i.test(order.tracking_url) ? order.tracking_url : null;

  return (
    <div className="min-h-screen bg-cream px-6 pt-32 pb-20">
      <section className="mx-auto max-w-lg rounded-3xl border border-ink/10 bg-white p-7 shadow-card sm:p-9">
        <h1 className="font-display text-3xl font-bold text-ink">Order status</h1>
        {order && step !== undefined ? (
          <>
            <p className="mt-2 text-sm text-ink/70">Order ID <span className="block break-all font-mono">{id}</span></p>
            <ol className="my-6 space-y-3">
              {steps.map(({ label, detail }, index) => (
                <li key={label} aria-current={index === step ? "step" : undefined} className={index === step ? "rounded-2xl bg-brand-50 p-4" : "px-4"}>
                  <p className={index <= step ? "font-semibold text-ink" : "text-ink/60"}>{label}</p>
                  {index === step && <p className="mt-1 text-sm leading-relaxed text-ink/70">{detail}</p>}
                </li>
              ))}
            </ol>
            {upgrade && (
              <p className="mb-4 text-sm text-ink/70">
                We upgraded your order to Express shipping at no extra charge.
                {upgradedEstimate && step === 2 && ` Estimated delivery ${upgradedEstimate}.`}
              </p>
            )}
            {!upgrade && estimate && <p className="mb-4 text-sm text-ink/70">Checkout delivery estimate: {estimate}.</p>}
            {step >= 3 && order.tracking_number && (
              <p className="mb-3 break-words text-sm text-ink/70">
                {order.carrier_name ? `${order.carrier_name} · ` : "Tracking number "}{order.tracking_number}
              </p>
            )}
            {step >= 3 && trackingUrl && (
              <a href={trackingUrl} target="_blank" rel="noreferrer" className="block font-semibold text-brand-700 underline">Track package with the carrier</a>
            )}
          </>
        ) : (
          <p className="mt-4 text-ink/70">
            {result?.error
              ? "Order status is temporarily unavailable. Please try again shortly."
              : "We couldn’t find a confirmed order with that ID. Check the link in your order email and try again."}
          </p>
        )}
        <p className="mt-6 text-sm text-ink/70">Questions? <a href="mailto:hello@flippingsmiles.com" className="underline">Email us</a>.</p>
        <Link href="/track" className="mt-3 inline-block text-sm font-semibold text-brand-700 underline">Look up an order</Link>
      </section>
    </div>
  );
}
