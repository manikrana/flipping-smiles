const { STUDIO_APP_URL, FULFILLMENT_WEBHOOK_SECRET } = process.env;
if (!STUDIO_APP_URL || !FULFILLMENT_WEBHOOK_SECRET) {
  throw new Error("Set STUDIO_APP_URL and FULFILLMENT_WEBHOOK_SECRET.");
}

const response = await fetch(new URL("/api/fulfillment/review-invites", STUDIO_APP_URL), {
  method: "POST",
  headers: { "x-fulfillment-secret": FULFILLMENT_WEBHOOK_SECRET },
  signal: AbortSignal.timeout(120_000),
});
if (!response.ok) throw new Error(`Review invitation job failed (HTTP ${response.status}).`);
console.log(await response.json());
