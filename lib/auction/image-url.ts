export function auctionImageUrl(src: string) {
  try {
    const url = new URL(src);
    if (url.hostname !== "drive.google.com" || url.protocol !== "https:") return src;
    const fileId = url.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1]
      ?? (url.pathname === "/open" || url.pathname === "/uc" ? url.searchParams.get("id") : null);
    if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) return src;
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1000`;
  } catch {
    return src;
  }
}
