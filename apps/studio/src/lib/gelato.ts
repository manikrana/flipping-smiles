import {
  GELATO_BOOK_PRODUCT_UID, GELATO_MIN_PAGES, GELATO_MAX_PAGES,
  isGelatoInnerPageCountSupported, type OrderDeliveryDetails,
} from "@kitabee/core";

const GELATO_API_KEY = process.env.GELATO_API_KEY!;
const GELATO_ORDERS_BASE = "https://order.gelatoapis.com";
const GELATO_PRODUCT_BASE = "https://product.gelatoapis.com";
// Live-confirmed against product.gelatoapis.com/v3/products/{PRODUCT_UID}/cover-dimensions:
// pageCount=27 -> INVALID_NUMBER_OF_PAGES, pageCount=28 -> accepted. Inner pages only.
export { GELATO_MIN_PAGES, GELATO_MAX_PAGES } from "@kitabee/core";

type GelatoOrderResult = {
  id: string;
};

type GelatoBox = { width: number; height: number; left: number; top: number };

export type GelatoCoverDimensions = {
  measureUnit: "mm";
  wraparoundInsideSize: GelatoBox & { thickness: number };
  contentFrontSize: GelatoBox;
  contentBackSize: GelatoBox;
  spineSize: GelatoBox;
  jointFrontSize: GelatoBox;
  jointBackSize: GelatoBox;
};

// Spine width is NOT a formula -- confirmed by querying this endpoint across
// the full 28-200 page range: it steps unevenly (e.g. flat 6mm from 28-50
// pages, then 9/11/14/16/18/19mm at higher counts), almost certainly discrete
// case-binding hardware sizes. Always call this live per order.
export async function getCoverDimensions(innerPageCount: number): Promise<GelatoCoverDimensions> {
  const res = await fetch(
    `${GELATO_PRODUCT_BASE}/v3/products/${GELATO_BOOK_PRODUCT_UID}/cover-dimensions?pageCount=${innerPageCount}`,
    { headers: { "X-API-KEY": GELATO_API_KEY } }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`Gelato cover-dimensions failed: ${JSON.stringify(json)}`);
  }
  return json;
}

export async function submitToGelato({
  orderId,
  pdfUrl,
  pageCount,
  delivery,
  shipmentMethodUid,
}: {
  orderId: string;
  pdfUrl: string;
  pageCount: number;
  delivery: OrderDeliveryDetails;
  shipmentMethodUid?: string;
}): Promise<GelatoOrderResult> {
  const { shipping, email, phone } = delivery;
  const [firstName, ...rest] = shipping.name.trim().split(" ");
  const lastName = rest.join(" ") || "-";

  if (!GELATO_API_KEY?.trim()) throw new Error("Set GELATO_API_KEY in Studio before sending to print.");
  if (!isGelatoInnerPageCountSupported(pageCount)) {
    throw new Error(`Gelato requires an even interior page count from ${GELATO_MIN_PAGES} to ${GELATO_MAX_PAGES}.`);
  }

  const body = {
    orderType: "order",
    orderReferenceId: orderId,
    // Guest checkouts have no separate customer account ID.
    customerReferenceId: orderId,
    currency: "USD",
    ...(shipmentMethodUid ? { shipmentMethodUid } : {}),
    shippingAddress: {
      firstName,
      lastName,
      addressLine1: shipping.line1,
      ...(shipping.line2 ? { addressLine2: shipping.line2 } : {}),
      city: shipping.city,
      state: shipping.state ?? "",
      postCode: shipping.zip,
      country: shipping.country,
      email,
      ...(phone ? { phone } : {}),
    },
    items: [
      {
        itemReferenceId: `${orderId}-book`,
        productUid: GELATO_BOOK_PRODUCT_UID,
        quantity: 1,
        // This hardcover's v3 order validator expects three PDF pages beyond
        // pageCount: the wraparound cover and two endpapers.
        pageCount,
        fileUrl: pdfUrl,
      },
    ],
  };

  const res = await fetch(`${GELATO_ORDERS_BASE}/v3/orders`, {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": GELATO_API_KEY.trim(),
    },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("Studio could not reach Gelato or the request timed out. Check its orders dashboard before retrying.");
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error("Gelato rejected Studio's API key. Check GELATO_API_KEY for this Studio instance.");
  }
  if (!res.ok) {
    throw new Error(`Gelato could not confirm the order (HTTP ${res.status}). Check its orders dashboard before retrying.`);
  }

  const json = await res.json();
  if (typeof json?.id !== "string" || !json.id) {
    throw new Error("Gelato returned no order ID. Check its orders dashboard before retrying.");
  }
  if (json.fulfillmentStatus === "failed" || json.fulfillmentStatus === "canceled") {
    throw new Error(`Gelato marked order ${json.id} as ${json.fulfillmentStatus}. Check its orders dashboard before retrying.`);
  }
  return { id: json.id };
}

export type GelatoOrderCost =
  | { cost: number; currency: string }
  | { cost: null; currency: string | null; reason: "missing_key" | "unauthorized" | "no_receipt" | "unavailable" };

/** Gelato purchase receipts less Gelato refunds, including tax. */
export async function getGelatoOrderCost(gelatoOrderId: string): Promise<GelatoOrderCost> {
  const apiKey = GELATO_API_KEY?.trim();
  if (!apiKey) return { cost: null, currency: null, reason: "missing_key" };
  const unavailable = { cost: null, currency: null, reason: "unavailable" } as const;
  try {
    const res = await fetch(`${GELATO_ORDERS_BASE}/v4/orders/${encodeURIComponent(gelatoOrderId)}`, {
      headers: { "X-API-KEY": apiKey },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) {
      return { cost: null, currency: null, reason: "unauthorized" };
    }
    if (!res.ok) return unavailable;

    const order = await res.json() as {
      currency?: string;
      receipts?: { transactionType?: string; currency?: string; totalInclVat?: number | string }[];
    };
    const receipts = order.receipts ?? [];
    if (receipts.length === 0) return { cost: null, currency: order.currency ?? null, reason: "no_receipt" };

    const currency = (receipts[0].currency ?? order.currency)?.toUpperCase();
    if (!currency) return unavailable;
    let cost = 0;
    for (const receipt of receipts) {
      const receiptCurrency = (receipt.currency ?? order.currency)?.toUpperCase();
      const value = receipt.totalInclVat;
      if (receiptCurrency !== currency || value == null || String(value).trim() === "") return unavailable;
      const amount = Number(value);
      if (!Number.isFinite(amount)) return unavailable;
      cost += receipt.transactionType === "refund" ? -Math.abs(amount) : amount;
    }
    return { cost: Math.round(cost * 100) / 100, currency };
  } catch {
    return unavailable;
  }
}
