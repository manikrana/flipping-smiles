import {
  GELATO_BOOK_PRODUCT_UID, gelatoOrderPageCount,
  type BookShippingQuote, type ShippingService,
} from "@kitabee/core";
import { usdToCents } from "./cartPricing";

export type ShippingAddress = {
  name: string;
  address: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
  country: "US";
};

export type ShippingDetails = { address: ShippingAddress; email: string; phone: string };

export type ShippingOption = {
  service: ShippingService;
  cents: number;
  minDays: number;
  maxDays: number;
};

export function liveShippingEnabled() {
  return process.env.GELATO_LIVE_SHIPPING === "true";
}

type QuotedBook = { id: string; innerPageCount: number };
type GelatoMethod = {
  name: string;
  shipmentMethodUid: string;
  currency: string;
  price: number;
  type: string;
  minDeliveryDays: number;
  maxDeliveryDays: number;
  isPrivate?: boolean;
};

export function readShippingDetails(form: FormData): ShippingDetails {
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const address: ShippingAddress = {
    name: read("name").replace(/\s+/g, " "),
    address: read("address"),
    address2: read("address2"),
    city: read("city"),
    state: read("state").toUpperCase(),
    zip: read("zip"),
    country: "US",
  };
  const email = read("email");
  const phone = read("phone");
  if (!address.name || !address.address || !address.city || !/^[A-Z]{2}$/.test(address.state) ||
      !/^\d{5}(-\d{4})?$/.test(address.zip) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a complete U.S. address, two-letter state code, ZIP code, and email.");
  }
  return { address, email, phone };
}

export async function quoteCartShipping(books: QuotedBook[], details: ShippingDetails) {
  const key = process.env.GELATO_API_KEY?.trim();
  if (!key) throw new Error("Shipping rates are temporarily unavailable. Please try again later.");
  const { address } = details;
  const recipient = {
    // Gelato requires these fields for a quote. It only needs the delivery
    // location to price shipping, so use store details until print approval.
    firstName: "Online",
    lastName: "Order",
    addressLine1: address.address,
    city: address.city,
    state: address.state,
    postCode: address.zip,
    country: address.country,
    email: "hello@flippingsmiles.com",
  };

  // Studio sends each book to Gelato separately. Quote the same parcels.
  const methodsByBook = await Promise.all(books.map(async (book) => {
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
        recipient,
        products: [{
          itemReferenceId: `${book.id}-book`,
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
    const quote = result.quotes?.find((entry) => entry.itemReferenceIds?.includes(`${book.id}-book`));
    return (quote?.shipmentMethods ?? []).filter((method) =>
      method.isPrivate !== false && method.currency === "USD" && method.name && method.shipmentMethodUid &&
      Number.isFinite(method.price) && method.price >= 0 &&
      Number.isInteger(method.minDeliveryDays) && method.minDeliveryDays >= 0 &&
      Number.isInteger(method.maxDeliveryDays) && method.maxDeliveryDays >= method.minDeliveryDays);
  }));

  const options: (ShippingOption & { lines: BookShippingQuote[] })[] = [];
  const services: ShippingService[] = ["standard", "express"];
  for (const service of services) {
    const methods = methodsByBook.map((bookMethods) => bookMethods
      .filter((method) => service === "express" ? method.type === "express" : ["normal", "standard"].includes(method.type))
      .sort((a, b) => a.price - b.price || a.maxDeliveryDays - b.maxDeliveryDays)[0]);
    if (methods.some((method) => !method)) continue;
    const lines = methods.map((method, index) => ({
      service,
      methodUid: method.shipmentMethodUid,
      methodName: method.name,
      cents: usdToCents(method.price),
      innerPageCount: books[index].innerPageCount,
      minDays: method.minDeliveryDays,
      maxDays: method.maxDeliveryDays,
    }));
    options.push({
      service, lines,
      cents: lines.reduce((sum, line) => sum + line.cents, 0),
      // For separate parcels the cart estimate is when all books arrive.
      minDays: Math.max(...lines.map((line) => line.minDays)),
      maxDays: Math.max(...lines.map((line) => line.maxDays)),
    });
  }
  return options;
}
