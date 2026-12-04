import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { AUCTION_DOMAIN, MAIN_SITE_ORIGIN } from "@/lib/auction/domains";
import { getAdminRole } from "@/lib/admin/auth";
import { AUCTION_HANDOFF_COOKIE, AUCTION_ORIGIN, auctionAdminPath } from "@/lib/admin/auction-handoff";

export async function GET(request: NextRequest) {
  const next = auctionAdminPath(request.nextUrl.searchParams.get("next"));
  if (request.nextUrl.hostname !== AUCTION_DOMAIN || !next) {
    return NextResponse.json({ error: "Invalid auction sign-in request." }, { status: 400 });
  }
  if (await getAdminRole() === "super") {
    return NextResponse.redirect(new URL(next, AUCTION_ORIGIN));
  }

  const verifier = randomBytes(32).toString("hex");
  const challenge = createHash("sha256").update(verifier).digest("hex");
  const issueUrl = new URL("/api/admin/auction-handoff/issue", MAIN_SITE_ORIGIN);
  issueUrl.searchParams.set("challenge", challenge);
  issueUrl.searchParams.set("next", next);
  const response = NextResponse.redirect(issueUrl);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(AUCTION_HANDOFF_COOKIE, verifier, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 120 });
  return response;
}
