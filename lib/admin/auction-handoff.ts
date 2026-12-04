import { AUCTION_DOMAIN } from "@/lib/auction/domains";

export const AUCTION_HANDOFF_COOKIE = "__Host-mh_auction_handoff";
export const AUCTION_ORIGIN = `https://${AUCTION_DOMAIN}`;

export function auctionAdminPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\r\n]/.test(value)) return null;
  const url = new URL(value, AUCTION_ORIGIN);
  if (url.origin !== AUCTION_ORIGIN || url.hash || (url.pathname !== "/admin/auctions" && !url.pathname.startsWith("/admin/auctions/"))) return null;
  return `${url.pathname}${url.search}`;
}

export function isHandoffChallenge(value: string | null): value is string {
  return value !== null && /^[a-f0-9]{64}$/.test(value);
}
