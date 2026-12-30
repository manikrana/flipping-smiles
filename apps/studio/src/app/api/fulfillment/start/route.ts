import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runFulfillmentJobs } from "@/lib/orderFulfillment";
import { cleanUpPreviewsWhenDue } from "@/lib/previewCleanup";
import { createServerClient } from "@/lib/supabase/server";

// Called server-to-server by the storefront's Stripe webhook once an order is
// paid. Authenticated with a shared secret (not the Studio site-password
// cookie — see middleware.ts). Responds immediately and runs the actual
// generation + PDF build in the background so the caller isn't stuck holding
// a connection open for the full pipeline.
export async function POST(req: NextRequest) {
  const expected = Buffer.from(process.env.FULFILLMENT_WEBHOOK_SECRET ?? "");
  const supplied = Buffer.from(req.headers.get("x-fulfillment-secret") ?? "");
  if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const payload: unknown = await req.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const orderId = "orderId" in payload ? payload.orderId : undefined;
  if (orderId !== undefined && (typeof orderId !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(orderId))) {
    return NextResponse.json({ error: "Invalid orderId" }, { status: 400 });
  }

  after(async () => {
    try {
      await runFulfillmentJobs(orderId);
    } catch (err) {
      console.error(`[fulfillment/start] order ${orderId} failed:`, err);
    }
    // Only on the scheduled wake-up, never while a customer's order is waiting.
    if (!orderId) await cleanUpPreviewsWhenDue(createServerClient());
  });

  return NextResponse.json({ ok: true }, { status: 202 });
}
