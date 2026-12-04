import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { AUCTION_DOMAIN } from "@/lib/auction/domains";
import { createAdminSession, verifyAuctionHandoff } from "@/lib/admin/auth";
import { AUCTION_HANDOFF_COOKIE, AUCTION_ORIGIN, auctionAdminPath, isHandoffChallenge } from "@/lib/admin/auction-handoff";

export async function GET(request: NextRequest) {
  const verifier = request.cookies.get(AUCTION_HANDOFF_COOKIE)?.value ?? null;
  const ticket = request.nextUrl.searchParams.get("ticket");
  if (request.nextUrl.hostname !== AUCTION_DOMAIN || !isHandoffChallenge(verifier) || !ticket || ticket.length > 4096) {
    return NextResponse.json({ error: "Invalid or expired auction sign-in. Please sign in again." }, { status: 400 });
  }
  let handoff: Awaited<ReturnType<typeof verifyAuctionHandoff>>;
  try {
    const challenge = createHash("sha256").update(verifier).digest("hex");
    handoff = await verifyAuctionHandoff(ticket, challenge);
  } catch {
    return NextResponse.json({ error: "Invalid or expired auction sign-in. Please sign in again." }, { status: 400 });
  }
  const next = auctionAdminPath(handoff.next);
  if (!next) return NextResponse.json({ error: "Invalid auction sign-in destination." }, { status: 400 });
  await createAdminSession("super", handoff.expiresAt);
  const response = NextResponse.redirect(new URL(next, AUCTION_ORIGIN));
  response.cookies.set(AUCTION_HANDOFF_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
