import type { Metadata } from "next";

const description = "Explore QuadClash 100 teams, standings, stats, sponsors and champions.";

export const metadata: Metadata = {
  metadataBase: new URL("https://mhsports53.vercel.app"),
  title: { absolute: "QUADCLASH 100" },
  description,
  openGraph: {
    title: "QuadClash 100",
    description,
    siteName: "QuadClash 100",
    type: "website",
    images: [{ url: "/quadclash100-season2-logo.png", alt: "QuadClash 100 logo" }],
  },
  twitter: {
    card: "summary",
    title: "QuadClash 100",
    description,
    images: ["/quadclash100-season2-logo.png"],
  },
  icons: {
    icon: "/quadclash100-season2-logo.png",
    shortcut: "/quadclash100-season2-logo.png",
    apple: "/quadclash100-season2-logo.png",
  },
};

export default function QuadClashLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
