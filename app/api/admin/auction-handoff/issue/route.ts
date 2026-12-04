import { NextResponse, type NextRequest } from "next/server";
import { MAIN_SITE_ORIGIN } from "@/lib/auction/domains";
import { createAuctionHandoff, getAdminSession } from "@/lib/admin/auth";
import { AUCTION_ORIGIN, auctionAdminPath, isHandoffChallenge } from "@/lib/admin/auction-handoff";

export async function GET(request: NextRequest) {
  const next = auctionAdminPath(request.nextUrl.searchParams.get("next"));
  const challenge = request.nextUrl.searchParams.get("challenge");
  if (request.nextUrl.origin !== MAIN_SITE_ORIGIN || !next || !isHandoffChallenge(challenge)) {
    return NextResponse.json({ error: "Invalid auction sign-in request." }, { status: 400 });
  }
  const session = await getAdminSession();
  if (session?.role !== "super") {
    const response = NextResponse.redirect(new URL(next, AUCTION_ORIGIN));
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  const ticket = await createAuctionHandoff(challenge, next, session.expiresAt);
  const destination = new URL("/api/admin/auction-handoff/complete", AUCTION_ORIGIN);
  destination.searchParams.set("ticket", ticket);
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
