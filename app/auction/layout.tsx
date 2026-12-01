import type { Metadata } from "next";

export const metadata: Metadata = {
  metadataBase: new URL("https://beyondauctions.vercel.app"),
  title: { absolute: "Beyond Auctions" },
  description: "Follow live tournament auctions, teams and player picks on Beyond Auctions.",
  openGraph: {
    title: "Beyond Auctions",
    description: "Follow live tournament auctions, teams and player picks on Beyond Auctions.",
    siteName: "Beyond Auctions",
    type: "website",
    images: [{ url: "/beyond-auctions-logo.png", alt: "Beyond Auctions" }],
  },
  twitter: {
    card: "summary",
    title: "Beyond Auctions",
    description: "Follow live tournament auctions, teams and player picks on Beyond Auctions.",
    images: ["/beyond-auctions-logo.png"],
  },
  icons: {
    icon: "/beyond-auctions-logo.png",
    shortcut: "/beyond-auctions-logo.png",
    apple: "/beyond-auctions-logo.png",
  },
};

export default function AuctionLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
