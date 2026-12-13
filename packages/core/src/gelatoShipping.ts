import { GELATO_BOOK_PRODUCT_UID, gelatoOrderPageCount, type BookShippingQuote, type ShippingDateRange, type ShippingService } from "./gelatoBook";
import type { OrderDeliveryDetails } from "./types/order";

export type QuotedBook = { id: string; innerPageCount: number };
type QuoteAddress = Omit<OrderDeliveryDetails["shipping"], "name">;

type GelatoMethod = {
  name: string;
  shipmentMethodUid: string;
  currency: string;
  price: number;
  type: string;
  minDeliveryDays: number;
  maxDeliveryDays: number;
  minDeliveryDate?: string;
  maxDeliveryDate?: string;
  isPrivate?: boolean;
};

export function isShippingDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export async function quoteBookShipping(book: QuotedBook, address: QuoteAddress): Promise<BookShippingQuote[]> {
  const key = process.env.GELATO_API_KEY?.trim();
  if (!key) throw new Error("Shipping rates are temporarily unavailable. Please try again later.");
  const itemReferenceId = `${book.id}-book`;
  const response = await fetch("https://order.gelatoapis.com/v4/orders:quote", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json", "X-API-KEY": key },
    body: JSON.stringify({
      orderReferenceId: book.id,
      customerReferenceId: book.id,
      currency: "USD",
      allowMultipleQuotes: false,
      recipient: {
        firstName: "Online",
        lastName: "Order",
        addressLine1: address.line1,
        ...(address.line2 ? { addressLine2: address.line2 } : {}),
        city: address.city,
        state: address.state,
        postCode: address.zip,
        country: address.country,
        email: "hello@flippingsmiles.com",
      },
      products: [{
        itemReferenceId,
        productUid: GELATO_BOOK_PRODUCT_UID,
        pageCount: gelatoOrderPageCount(book.innerPageCount),
        quantity: 1,
      }],
    }),
  });
  if (!response.ok) throw new Error(`Gelato quote HTTP ${response.status}`);
  const result = await response.json() as {
    quotes?: { itemReferenceIds?: string[]; shipmentMethods?: GelatoMethod[] }[];
  };
  const quote = result.quotes?.find((entry) => entry.itemReferenceIds?.includes(itemReferenceId));
  const lines: BookShippingQuote[] = [];
  for (const method of quote?.shipmentMethods ?? []) {
    const service: ShippingService | null = method.type === "express" ? "express"
      : ["normal", "standard"].includes(method.type) ? "standard" : null;
    const cents = Math.round(method.price * 100);
    if (!service || method.isPrivate === false || method.currency !== "USD" ||
        !method.name || !method.shipmentMethodUid || !Number.isFinite(method.price) ||
        method.price < 0 || !Number.isSafeInteger(cents) ||
        !Number.isInteger(method.minDeliveryDays) || method.minDeliveryDays < 0 ||
        !Number.isInteger(method.maxDeliveryDays) || method.maxDeliveryDays < method.minDeliveryDays) continue;
    lines.push({
      service, cents, methodUid: method.shipmentMethodUid, methodName: method.name,
      innerPageCount: book.innerPageCount, minDays: method.minDeliveryDays, maxDays: method.maxDeliveryDays,
      ...(isShippingDate(method.minDeliveryDate) && isShippingDate(method.maxDeliveryDate) &&
        method.minDeliveryDate <= method.maxDeliveryDate
        ? { minDate: method.minDeliveryDate, maxDate: method.maxDeliveryDate } : {}),
    });
  }
  return lines.sort((a, b) => a.cents - b.cents || a.maxDays - b.maxDays);
}

const HOLIDAY_START = "2026-12-01";
const HOLIDAY_DEADLINE = "2026-12-24";
const businessDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
});

export function holidayUpgradeActive(now: Date) {
  const today = businessDate.format(now);
  return today >= HOLIDAY_START && today <= HOLIDAY_DEADLINE;
}

export function readHolidayUpgradeCap(value: string | undefined) {
  if (!value?.trim() || !/^\d+$/.test(value.trim())) return null;
  const cents = Number(value);
  return Number.isSafeInteger(cents) ? cents : null;
}

const HOLIDAY_DELAY_BUSINESS_DAYS = 2;
const US_HOLIDAY_CLOSURES = new Set(["2026-12-25", "2027-01-01"]);

export function holidayDeliveryWindow(
  quote: Pick<BookShippingQuote, "minDate" | "maxDate">,
  now: Date,
  reviewBufferDays: number,
): ShippingDateRange | undefined {
  if (!holidayUpgradeActive(now) || !isShippingDate(quote.minDate) || !isShippingDate(quote.maxDate) ||
      quote.minDate < businessDate.format(now) || quote.minDate > quote.maxDate) return;

  const earliest = new Date(quote.minDate);
  earliest.setUTCDate(earliest.getUTCDate() + reviewBufferDays);
  const latest = new Date(quote.maxDate);
  latest.setUTCDate(latest.getUTCDate() + reviewBufferDays);
  let businessDays = 0;
  while (businessDays < HOLIDAY_DELAY_BUSINESS_DAYS) {
    latest.setUTCDate(latest.getUTCDate() + 1);
    const day = latest.getUTCDay();
    if (day !== 0 && day !== 6 && !US_HOLIDAY_CLOSURES.has(latest.toISOString().slice(0, 10))) businessDays++;
  }
  return { minDate: earliest.toISOString().slice(0, 10), maxDate: latest.toISOString().slice(0, 10) };
}

export function chooseHolidayUpgrade(
  paidStandard: BookShippingQuote,
  currentQuotes: BookShippingQuote[],
  capCents: number | null,
  now: Date,
  reviewBufferDays: number,
): (BookShippingQuote & { deliveryWindow: ShippingDateRange }) | undefined {
  if (capCents === null || paidStandard.service !== "standard") return;
  const standard = currentQuotes.find((line) => line.service === "standard" && line.methodUid === paidStandard.methodUid);
  const standardWindow = standard && holidayDeliveryWindow(standard, now, reviewBufferDays);
  if (!standardWindow || standardWindow.maxDate <= HOLIDAY_DEADLINE) return;

  for (const line of currentQuotes) {
    if (line.service !== "express" || line.cents - paidStandard.cents > capCents) continue;
    const deliveryWindow = holidayDeliveryWindow(line, now, reviewBufferDays);
    if (deliveryWindow && deliveryWindow.maxDate <= HOLIDAY_DEADLINE) return { ...line, deliveryWindow };
  }
}
