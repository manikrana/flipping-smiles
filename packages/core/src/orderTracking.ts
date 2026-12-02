import type { BookShippingQuote } from "./gelatoBook";

const ORDER_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const STORE_ORIGIN = "https://www.flippingsmiles.com";

export function parseOrderId(value: unknown): string | null {
  return typeof value === "string" && ORDER_ID.test(value) ? value.toLowerCase() : null;
}

export function customerOrderUrl(orderId: string) {
  return `${STORE_ORIGIN}/track/${encodeURIComponent(orderId)}`;
}

export function formatOrderDeliveryEstimate(quote: Pick<BookShippingQuote, "minDays" | "maxDays"> | null) {
  if (!quote) return null;
  const { minDays, maxDays } = quote;
  if (!Number.isInteger(minDays) || !Number.isInteger(maxDays) || minDays < 0 || maxDays < minDays) return null;
  const days = minDays === maxDays ? minDays : `${minDays}–${maxDays}`;
  return `${days} ${minDays === 1 && maxDays === 1 ? "day" : "days"} from print approval`;
}
