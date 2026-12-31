import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendDueReviewInvitations } from "@/lib/reviewInvites";

export async function POST(request: Request) {
  const expected = Buffer.from(process.env.FULFILLMENT_WEBHOOK_SECRET ?? "");
  const supplied = Buffer.from(request.headers.get("x-fulfillment-secret") ?? "");
  if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await sendDueReviewInvitations());
  } catch {
    return NextResponse.json({ error: "Could not process review requests." }, { status: 503 });
  }
}
