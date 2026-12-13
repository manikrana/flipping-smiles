import type { BookShippingQuote } from "./gelatoBook";
import { isShippingDate } from "./gelatoShipping";

const ORDER_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const STORE_ORIGIN = "https://www.flippingsmiles.com";

export function parseOrderId(value: unknown): string | null {
  return typeof value === "string" && ORDER_ID.test(value) ? value.toLowerCase() : null;
}

export function customerOrderUrl(orderId: string) {
  return `${STORE_ORIGIN}/track/${encodeURIComponent(orderId)}`;
}

export function formatOrderDeliveryEstimate(quote: Pick<BookShippingQuote, "minDays" | "maxDays" | "deliveryWindow"> | null) {
  if (!quote) return null;
  const calendarEstimate = quote.deliveryWindow && formatShippingDateRange(quote.deliveryWindow);
  if (calendarEstimate) return calendarEstimate;
  const { minDays, maxDays } = quote;
  if (!Number.isInteger(minDays) || !Number.isInteger(maxDays) || minDays < 0 || maxDays < minDays) return null;
  const days = minDays === maxDays ? minDays : `${minDays}–${maxDays}`;
  return `${days} ${minDays === 1 && maxDays === 1 ? "day" : "days"} from print approval`;
}

export function formatShippingDateRange(quote: { minDate: string; maxDate: string }) {
  if (!isShippingDate(quote.minDate) || !isShippingDate(quote.maxDate) || quote.minDate > quote.maxDate) return null;
  const format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const start = format.format(new Date(quote.minDate));
  return quote.minDate === quote.maxDate ? start : `${start}–${format.format(new Date(quote.maxDate))}`;
}

export function getOrderExpressUpgrade(quote: BookShippingQuote | null | undefined) {
  const upgrade = quote?.expressUpgrade;
  if (upgrade) return { ...upgrade, estimate: formatOrderDeliveryEstimate(upgrade) };
  const legacyUpgrade = quote?.holidayUpgrade;
  return legacyUpgrade ? { ...legacyUpgrade, estimate: formatShippingDateRange(legacyUpgrade) } : null;
}
