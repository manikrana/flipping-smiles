const GELATO_API_KEY = process.env.GELATO_API_KEY!;
const GELATO_ORDERS_BASE = "https://order.gelatoapis.com";
const GELATO_PRODUCT_BASE = "https://product.gelatoapis.com";
const PRODUCT_UID = "photobooks-hardcover_pf_200x200-mm-8x8-inch_pt_170-gsm-65lb-coated-silk_cl_4-4_ccl_4-4_bt_glued-left_ct_matt-lamination_prt_1-0_cpt_130-gsm-65-lb-cover-coated-silk_ver";

// Live-confirmed against product.gelatoapis.com/v3/products/{PRODUCT_UID}/cover-dimensions:
// pageCount=27 -> INVALID_NUMBER_OF_PAGES, pageCount=28 -> accepted. Inner pages only.
export const GELATO_MIN_PAGES = 28;
export const GELATO_MAX_PAGES = 200;

type ShippingAddress = {
  name: string;
  address: string;
  city: string;
  state?: string;
  zip: string;
  country: string;
  email: string;
};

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
    `${GELATO_PRODUCT_BASE}/v3/products/${PRODUCT_UID}/cover-dimensions?pageCount=${innerPageCount}`,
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
  shipping,
}: {
  orderId: string;
  pdfUrl: string;
  pageCount: number;
  shipping: ShippingAddress;
}): Promise<GelatoOrderResult> {
  const [firstName, ...rest] = shipping.name.trim().split(" ");
  const lastName = rest.join(" ") || "-";

  if (!GELATO_API_KEY?.trim()) throw new Error("Set GELATO_API_KEY in Studio before sending to print.");

  const body = {
    orderType: "order",
    orderReferenceId: orderId,
    // Guest checkouts have no separate customer account ID.
    customerReferenceId: orderId,
    currency: "USD",
    shippingAddress: {
      firstName,
      lastName,
      addressLine1: shipping.address,
      city: shipping.city,
      state: shipping.state ?? "",
      postCode: shipping.zip,
      country: shipping.country,
      email: shipping.email,
    },
    items: [
      {
        itemReferenceId: `${orderId}-book`,
        productUid: PRODUCT_UID,
        quantity: 1,
        // The Orders API counts both sides of the front and back covers.
        pageCount: pageCount + 4,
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
