const { STUDIO_APP_URL, FULFILLMENT_WEBHOOK_SECRET } = process.env;
if (!STUDIO_APP_URL || !FULFILLMENT_WEBHOOK_SECRET) {
  throw new Error("Set STUDIO_APP_URL and FULFILLMENT_WEBHOOK_SECRET");
}

const response = await fetch(new URL("/api/fulfillment/start", STUDIO_APP_URL), {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-fulfillment-secret": FULFILLMENT_WEBHOOK_SECRET,
  },
  body: "{}",
  signal: AbortSignal.timeout(10_000),
});
if (response.status !== 202) {
  throw new Error(`Studio rejected the fulfillment wake-up: HTTP ${response.status}`);
}
console.info("Studio accepted the fulfillment wake-up (HTTP 202)");
