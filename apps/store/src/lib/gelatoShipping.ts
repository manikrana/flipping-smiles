import {
  quoteBookShipping,
  type BookShippingQuote, type QuotedBook, type ShippingService,
} from "@kitabee/core";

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

export async function quoteCartShipping(books: QuotedBook[], { address }: ShippingDetails) {
  const methodsByBook = await Promise.all(books.map((book) => quoteBookShipping(book, {
    line1: address.address, line2: address.address2, city: address.city,
    state: address.state, zip: address.zip, country: address.country,
  })));
  const options: (ShippingOption & { lines: BookShippingQuote[] })[] = [];
  const services: ShippingService[] = ["standard", "express"];
  for (const service of services) {
    const methods = methodsByBook.map((bookMethods) => bookMethods.find((method) => method.service === service));
    if (methods.some((method) => !method)) continue;
    const lines = methods.map((method) => {
      const { service, methodUid, methodName, cents, innerPageCount, minDays, maxDays } = method!;
      return { service, methodUid, methodName, cents, innerPageCount, minDays, maxDays };
    });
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
