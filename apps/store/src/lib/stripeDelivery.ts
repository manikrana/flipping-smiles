import { getStripe } from "./stripe";
import type { OrderDeliveryDetails } from "@kitabee/core";

async function getPaidStripeCustomer(intentId: string) {
  const intent = await getStripe().paymentIntents.retrieve(intentId, { expand: ["customer"] });
  const customer = intent.customer;
  if (intent.status !== "succeeded" || !customer || typeof customer === "string" || customer.deleted) {
    throw new Error("The paid Stripe customer is unavailable.");
  }
  return customer;
}

export async function getStripeDeliveryEmail(intentId: string) {
  const customer = await getPaidStripeCustomer(intentId);
  if (!customer.email?.trim()) throw new Error("Stripe has no delivery email for this order.");
  return customer.email;
}

export async function getStripeDeliveryDetails(intentId: string): Promise<OrderDeliveryDetails> {
  const customer = await getPaidStripeCustomer(intentId);
  const shipping = customer.shipping;
  const address = shipping?.address;
  if (!customer.email?.trim() || !shipping?.name || !address?.line1 || !address.city ||
      !address.state || !address.postal_code || address.country !== "US") {
    throw new Error("Stripe has incomplete delivery details for this order.");
  }
  return {
    email: customer.email,
    phone: shipping.phone ?? customer.phone ?? null,
    shipping: {
      name: shipping.name,
      line1: address.line1,
      line2: address.line2 ?? undefined,
      city: address.city,
      state: address.state,
      zip: address.postal_code,
      country: address.country,
    },
  };
}
