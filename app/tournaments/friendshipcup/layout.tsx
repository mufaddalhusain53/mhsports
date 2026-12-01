import type { Metadata } from "next";

const description = "Explore Friendship Cup records, fixtures, standings and champions.";

export const metadata: Metadata = {
  metadataBase: new URL("https://mhsports53.vercel.app"),
  title: { absolute: "Friendship Cup" },
  description,
  openGraph: {
    title: "Friendship Cup",
    description,
    siteName: "Friendship Cup",
    type: "website",
    images: [{ url: "/friendship-cup-logo.png", alt: "Friendship Cup logo" }],
  },
  twitter: {
    card: "summary",
    title: "Friendship Cup",
    description,
    images: ["/friendship-cup-logo.png"],
  },
  icons: {
    icon: "/friendship-cup-logo.png",
    shortcut: "/friendship-cup-logo.png",
    apple: "/friendship-cup-logo.png",
  },
};

export default function FriendshipCupLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
