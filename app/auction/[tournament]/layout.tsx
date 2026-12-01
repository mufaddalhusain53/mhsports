import type { Metadata } from "next";
import { getTournamentIdentity } from "@/lib/auction/tournament-identity";

export async function generateMetadata({ params }: { params: Promise<{ tournament: string }> }): Promise<Metadata> {
  const { tournament } = await params;
  const { data: identity } = await getTournamentIdentity(tournament);
  if (!identity) return {};

  const title = `${identity.name} | Beyond Auctions`;
  const description = `Follow the ${identity.name} auction, teams and player picks on Beyond Auctions.`;
  const image = identity.tournament_logo_url || "/beyond-auctions-logo.png";
  return {
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      siteName: "Beyond Auctions",
      type: "website",
      images: [{ url: image, alt: identity.tournament_logo_url ? `${identity.name} logo` : "Beyond Auctions" }],
    },
    twitter: { card: "summary", title, description, images: [image] },
  };
}

export default function TournamentLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
