import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { parseOrderId } from "@kitabee/core";

const COOKIE = "flippingsmiles_unlocked";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/review/") && parseOrderId(pathname.slice("/review/".length))) {
    const headers = new Headers(request.headers);
    headers.set("x-store-private-review", "1");
    const response = NextResponse.next({ request: { headers } });
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  if (pathname === "/api/webhooks/stripe" || pathname === "/api/webhooks/gelato" ||
      pathname === "/api/internal/order-delivery" || pathname === "/track" ||
      /^\/track\/[^/]+$/.test(pathname) || /^\/api\/books\/download\/[^/]+$/.test(pathname)) {
    return NextResponse.next();
  }
  const password = process.env.SITE_PASSWORD;

  // If no password is configured, site is open
  if (!password) return NextResponse.next();

  const unlocked = request.cookies.get(COOKIE)?.value === password;
  if (unlocked) return NextResponse.next();

  const url = request.nextUrl.clone();
  const legacyOrder = /^\/orders\/([^/]+)$/.exec(pathname);
  const orderId = legacyOrder && parseOrderId(legacyOrder[1]);
  if (orderId) {
    url.pathname = `/track/${orderId}`;
    url.search = "";
    return NextResponse.redirect(url);
  }

  const from = request.nextUrl.pathname;
  url.pathname = "/unlock";
  url.searchParams.set("from", from);
  return NextResponse.redirect(url);
}

export const config = {
  // brand/ and holiday/ are public images; the image optimizer fetches them
  // server-side without the unlock cookie, so they must skip the gate.
  matcher: ["/((?!_next/static|_next/image|brand/|holiday/|favicon\\.ico|unlock).*)"],
};
