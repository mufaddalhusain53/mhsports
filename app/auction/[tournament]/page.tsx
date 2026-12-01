import AuctionPublic from "./auction-public";
import { getTournamentIdentity } from "@/lib/auction/tournament-identity";

export const instant = false;

export default async function AuctionHomePage({ params }: { params: Promise<{ tournament: string }> }) {
  const { tournament } = await params;
  const { data, error } = await getTournamentIdentity(tournament);
  return <AuctionPublic key={tournament} slug={tournament} view="home" loadingLogoUrl={error ? undefined : data?.tournament_logo_url || "/beyond-auctions-logo.png"} />;
}
