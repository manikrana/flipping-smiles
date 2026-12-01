import type { OrderDeliveryDetails } from "@kitabee/core";

export async function getStripeDelivery(orderId: string, purpose: "print"): Promise<OrderDeliveryDetails>;
export async function getStripeDelivery(orderId: string, purpose: "email"): Promise<Pick<OrderDeliveryDetails, "email">>;
export async function getStripeDelivery(orderId: string, purpose: "print" | "email") {
  const secret = process.env.FULFILLMENT_WEBHOOK_SECRET;
  if (!secret) throw new Error("Studio is missing its fulfillment secret for Stripe delivery lookup.");
  const storeUrl = process.env.STORE_APP_URL ||
    (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://www.flippingsmiles.com");
  const response = await fetch(new URL("/api/internal/order-delivery", storeUrl), {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "x-fulfillment-secret": secret },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ orderId, purpose }),
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Could not load delivery details from Stripe (HTTP ${response.status}).`);
  return response.json();
}
