"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AuctionImage from "@/app/components/AuctionImage";
import AuctionResultTag from "@/app/auction/AuctionResultTag";
import DeveloperWatermark from "@/app/auction/DeveloperWatermark";
import PlayerCard from "@/app/auction/PlayerCard";
import PlayerSearch from "@/app/auction/PlayerSearch";
import TeamMark from "@/app/auction/TeamMark";
import ViewerSelect from "@/app/auction/ViewerSelect";
import SoldFireworks from "../sold-fireworks";
import { sortSponsors } from "@/lib/auction/sponsors";
import { getAuctionBasePrice, getAuctionSoldCounts, getAuctionTeamMaxBid, isAuctionCategoryFull, upsertAuctionCategory, type AuctionBidCategory } from "@/lib/auction/pricing";
import { displayPlayerCategory } from "@/lib/auction/player-category";
import type { ProjectorPlayerField } from "@/lib/auction/projector-fields";
import type { ProjectorTheme } from "@/lib/auction/projector-theme";
import type { AuctionColorTheme } from "@/lib/auction/color-theme";
import { supabase } from "@/lib/supabase/client";

type Team = { id: string; name: string; slug: string; logo_url: string | null; points_remaining: number; rtm_count: number };
type Player = {
  id: string; player_number: number; full_name: string; category: string; category_id: string | null; role: string | null;
  age: number | null; batting_style: string | null; bowling_style: string | null; previous_team: string | null; photo_url: string | null;
  status: "available" | "sold" | "unsold"; sold_team_id: string | null; sold_price: number | null; rtm_team_id: string | null;
};
type Sponsor = { id: string; name: string; sponsor_title: string | null; logo_url: string | null; display_order: number };
type Tournament = {
  id: string; slug: string; name: string; status: string; rtm_enabled: boolean; points_per_team: number; base_price: number; min_squad_size: number; max_squad_size: number;
  current_player_id: string | null; current_bid: number | null; current_bid_team_id: string | null;
  background_url: string | null; tournament_logo_url: string | null; organizer_logo_urls: string[]; projector_player_fields: ProjectorPlayerField[]; show_player_category: boolean; projector_theme: ProjectorTheme; color_theme: AuctionColorTheme;
};
type Data = { tournament: Tournament; teams: Team[]; players: Player[]; categories: AuctionBidCategory[]; sponsors: Sponsor[] };
type Tab = "live" | "teams" | "players";

function points(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : Number(value).toLocaleString("en-IN");
}

function playerDetails(player: Player, fields: ProjectorPlayerField[], showCategory: boolean) {
  const role = player.role?.trim();
  const category = displayPlayerCategory(player.category);
  return [
    ...(showCategory && category ? [{ label: "Category", value: category }] : []),
    ...(fields.includes("skill") && role ? [{ label: "Player Role", value: role }] : []),
    ...(fields.includes("age") && player.age !== null ? [{ label: "Age", value: String(player.age) }] : []),
    ...(fields.includes("batting_style") && player.batting_style?.trim() ? [{ label: "Batting style", value: player.batting_style.trim() }] : []),
    ...(fields.includes("bowling_style") && player.bowling_style?.trim() ? [{ label: "Bowling style", value: player.bowling_style.trim() }] : []),
    ...(fields.includes("previous_team") && player.previous_team?.trim() ? [{ label: "Last Season Team", value: player.previous_team.trim() }] : []),
  ];
}

export default function AuctionProjector({ slug }: { slug: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("live");
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | Player["status"]>("all");
  const [filterCategory, setFilterCategory] = useState("");
  const [logoIndex, setLogoIndex] = useState(0);
  const playerListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/auctions/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load projector view.");
        if (active) setData(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load projector view.");
      });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!data?.tournament.id) return;
    const tournamentId = data.tournament.id;
    const channel = supabase.channel(`projector-auction-${tournamentId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "auction_tournaments", filter: `slug=eq.${slug}` }, ({ new: row }) => {
        setData((previous) => previous ? { ...previous, tournament: { ...previous.tournament, ...(row as Partial<Tournament>) } } : previous);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "auction_teams", filter: `tournament_id=eq.${tournamentId}` }, (change) => {
        const row = change.new as Partial<Team>;
        setData((previous) => {
          if (!previous) return previous;
          if (change.eventType === "DELETE") return { ...previous, teams: previous.teams.filter((team) => team.id !== change.old.id) };
          return { ...previous, teams: previous.teams.map((team) => team.id === row.id ? { ...team, ...row } : team) };
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "auction_players", filter: `tournament_id=eq.${tournamentId}` }, (change) => {
        const row = change.new as Partial<Player>;
        setData((previous) => {
          if (!previous) return previous;
          if (change.eventType === "DELETE") return { ...previous, players: previous.players.filter((player) => player.id !== change.old.id) };
          return { ...previous, players: previous.players.map((player) => player.id === row.id ? { ...player, ...row } : player) };
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "auction_categories", filter: `tournament_id=eq.${tournamentId}` }, (change) => {
        const row = change.new as AuctionBidCategory;
        setData((previous) => {
          if (!previous) return previous;
          if (change.eventType === "DELETE") return { ...previous, categories: previous.categories.filter((category) => category.id !== change.old.id) };
          return { ...previous, categories: upsertAuctionCategory(previous.categories, row) };
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "auction_sponsors", filter: `tournament_id=eq.${tournamentId}` }, (change) => {
        const row = change.new as Partial<Sponsor>;
        setData((previous) => {
          if (!previous) return previous;
          if (change.eventType === "DELETE") return { ...previous, sponsors: previous.sponsors.filter((sponsor) => sponsor.id !== change.old.id) };
          const exists = previous.sponsors.some((sponsor) => sponsor.id === row.id);
          return { ...previous, sponsors: sortSponsors(exists ? previous.sponsors.map((sponsor) => sponsor.id === row.id ? { ...sponsor, ...row } : sponsor) : [...previous.sponsors, row as Sponsor]) };
        });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [data?.tournament.id, slug]);

  useEffect(() => {
    function updateFullscreen() {
      setFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setLogoIndex((index) => index + 1), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (data?.players ?? []).filter((player) =>
      (filterStatus === "all" || player.status === filterStatus)
      && (!filterCategory || player.category.trim() === filterCategory)
      && (!query || `${player.full_name} ${player.player_number} ${player.category} ${player.status}`.toLocaleLowerCase().includes(query))
    );
  }, [data?.players, search, filterStatus, filterCategory]);
  const categoryValues = useMemo(
    () => Array.from(new Set((data?.players ?? []).map((player) => player.category.trim()).filter((value) => value && value.toUpperCase() !== "NONE"))),
    [data?.players]
  );
  const soldPlayers = useMemo(() => (data?.players ?? []).filter((player) => player.status === "sold"), [data?.players]);

  function resetPlayerScroll() {
    playerListRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }

  async function toggleFullscreen() {
    const projector = document.getElementById("auction-projector");
    if (!document.fullscreenElement) await projector?.requestFullscreen();
    else await document.exitFullscreen();
  }

  if (!data) return <main className="grid h-dvh place-items-center overflow-hidden bg-slate-950 p-6 text-center text-white"><p>{error || "Loading projector…"}</p></main>;

  const { tournament, teams, players, categories, sponsors } = data;
  const currentPlayer = players.find((player) => player.id === tournament.current_player_id);
  const currentTeam = teams.find((team) => team.id === tournament.current_bid_team_id);
  const resultTeam = currentPlayer?.status === "sold"
    ? teams.find((team) => team.id === currentPlayer.sold_team_id)
    : undefined;
  const activeTeam = currentTeam ?? resultTeam;
  const soldCounts = getAuctionSoldCounts(players);
  const teamMaxBid = (team: Team) => isAuctionCategoryFull(team.id, currentPlayer?.category_id, categories, soldCounts)
    ? "Player Category Fulfilled"
    : points(getAuctionTeamMaxBid(team, currentPlayer, categories, tournament, soldCounts));
  const organizerLogos = tournament.organizer_logo_urls ?? [];
  const sponsorLogos = sponsors.filter((sponsor) => sponsor.logo_url);
  const organizerLogo = organizerLogos.length ? organizerLogos[logoIndex % organizerLogos.length] : null;
  const sponsor = sponsorLogos.length ? sponsorLogos[logoIndex % sponsorLogos.length] : null;
  const highestSoldPlayer = soldPlayers.reduce<Player | null>(
    (highest, player) => (player.sold_price ?? 0) > (highest?.sold_price ?? 0) ? player : highest,
    null
  );
  const highestSoldTeam = highestSoldPlayer
    ? teams.find((team) => team.id === highestSoldPlayer.sold_team_id)
    : undefined;
  const teamSummaries = teams.map((team) => ({
    team,
    squadSize: soldPlayers.filter((player) => player.sold_team_id === team.id).length,
  }));
  const movingTeamSummary = teamSummaries.length > 4;
  const detailCards = currentPlayer ? playerDetails(currentPlayer, tournament.projector_player_fields, tournament.show_player_category) : [];
  const introductionAvailable = tab === "live" && tournament.status === "live" && tournament.projector_theme === "spotlight" && currentPlayer?.status === "available";
  const showIntroduction = introductionAvailable && !tournament.current_bid_team_id;
  const selectedTeam = tab === "teams" ? teams.find((team) => team.id === selectedTeamId) : undefined;
  const displayedPlayers = selectedTeam ? soldPlayers.filter((player) => player.sold_team_id === selectedTeam.id) : filteredPlayers;
  const showingTeamList = tab === "teams" && !selectedTeam;
  const backgroundStyle = tournament.background_url
    ? { backgroundImage: `linear-gradient(var(--auction-background-overlay), var(--auction-background-overlay)), url("${tournament.background_url.replace(/["\\]/g, "")}")` }
    : undefined;

  return (
    <main id="auction-projector" data-auction-color-theme={tournament.color_theme ?? "blue"} style={backgroundStyle} className="auction-theme-background relative h-dvh w-screen overflow-hidden bg-cover bg-center p-2 text-white">
      {tab === "live" && currentPlayer?.status === "sold" && <SoldFireworks />}
      <div className="auction-theme-glow mx-auto flex h-full max-w-[1920px] flex-col gap-0 overflow-hidden rounded-xl">
        <header className="grid h-[20dvh] min-h-[150px] max-h-[250px] shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6 lg:h-[23dvh] lg:max-h-[300px]">
          <div className="flex h-full items-center justify-start overflow-hidden">{organizerLogo && <AuctionImage src={organizerLogo} alt="Tournament organizer" width={520} height={520} className="h-[16dvh] max-h-[220px] w-auto max-w-[26vw] object-contain drop-shadow-[0_0_30px_rgba(255,178,80,0.35)] lg:h-[20dvh] lg:max-h-[260px]" />}</div>
          <div className="flex min-w-0 items-center justify-center gap-2 text-center sm:gap-4">
            {tournament.tournament_logo_url && <AuctionImage src={tournament.tournament_logo_url} alt="Tournament logo" width={760} height={760} className="h-[18dvh] max-h-[240px] w-auto max-w-[42vw] object-contain drop-shadow-[0_0_36px_rgba(255,178,80,0.4)] lg:h-[22dvh] lg:max-h-[285px]" />}
          </div>
          <div className="flex h-full min-w-0 items-center justify-end">
            {sponsor?.logo_url && <div className="flex max-w-full flex-col items-center justify-center">
              {sponsor.sponsor_title && <p className="auction-projector-sponsor-label auction-theme-accent-border auction-theme-accent-text max-w-full truncate text-center text-[10px] font-black uppercase tracking-[0.16em] sm:text-xs lg:rounded-full lg:border lg:bg-slate-950/85 lg:px-3 lg:py-0.5 lg:leading-none lg:shadow-md">{sponsor.sponsor_title}</p>}
              <div className="mt-1 flex h-[12dvh] max-h-[150px] max-w-full items-center justify-center rounded-lg bg-slate-200/80 px-4 py-1 lg:h-[17dvh] lg:max-h-[200px]">
                <AuctionImage src={sponsor.logo_url} alt={sponsor.name} width={420} height={160} className="h-[11dvh] max-h-[140px] w-auto max-w-[22vw] object-contain lg:h-[16dvh] lg:max-h-[190px]" />
              </div>
              <p className="auction-projector-sponsor-label max-w-full truncate text-center text-[9px] font-bold uppercase tracking-wide text-white/75 sm:text-[10px] lg:rounded-md lg:border lg:border-white/20 lg:bg-slate-950/85 lg:px-3 lg:py-0.5 lg:text-xs lg:leading-none lg:text-white lg:shadow-md">{sponsor.name.toUpperCase()}</p>
            </div>}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col">
        <section className="min-h-0 flex-1 overflow-hidden rounded-none bg-transparent p-0 relative">
          {introductionAvailable && currentPlayer && <div key={currentPlayer.id} aria-hidden="true" className={`auction-player-introduction${showIntroduction ? "" : " auction-player-introduction-dismissed"}`}>
            <div className="auction-player-introduction-layout">
              <div className="auction-player-introduction-photo">
                {currentPlayer.photo_url ? <AuctionImage src={currentPlayer.photo_url} alt="" width={480} height={480} className="h-full w-full object-cover" /> : <span aria-hidden="true" className="grid h-full w-full place-items-center bg-slate-700 text-[clamp(3rem,7vw,6rem)]">🏏</span>}
                <span className="absolute left-0 top-0 rounded-full bg-yellow-300 px-2 py-1 text-sm font-black text-slate-950 shadow-md sm:text-lg">#{currentPlayer.player_number}</span>
              </div>
              <div className="auction-player-introduction-details">
                <div className="auction-theme-accent-gradient break-words rounded-r-xl px-4 py-1.5 text-lg font-black uppercase leading-tight text-white sm:text-2xl">{currentPlayer.full_name}</div>
                {detailCards.map((detail) => <div key={detail.label} className="auction-theme-panel rounded-r-lg px-4 py-1 text-white">
                  <p className="auction-theme-accent-text text-[10px] font-bold uppercase tracking-wide sm:text-xs">{detail.label}</p>
                  <p className="break-words text-sm font-black uppercase leading-tight sm:text-base">{detail.value}</p>
                </div>)}
              </div>
            </div>
          </div>}
          {tab === "live" && tournament.projector_theme === "spotlight" && <div className={`grid h-full min-h-0 grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)] items-center gap-3 p-3 sm:gap-5 sm:px-6 ${showIntroduction ? "auction-player-live-during-intro" : introductionAvailable ? "auction-player-live-transition" : ""}`}>
            {currentPlayer ? <section aria-label="Player profile" className="flex min-h-0 min-w-0 items-center gap-3 sm:gap-5">
              <div className="relative shrink-0">
                <div className="overflow-hidden rounded-full border-4 border-yellow-300 bg-slate-200 shadow-[0_0_24px_rgba(250,204,21,0.4)]">
                  {currentPlayer.photo_url ? <AuctionImage src={currentPlayer.photo_url} alt={currentPlayer.full_name} width={480} height={480} className="h-[min(31dvh,22vw)] w-[min(31dvh,22vw)] object-cover" /> : <div className="grid h-[min(31dvh,22vw)] w-[min(31dvh,22vw)] place-items-center bg-slate-700 text-5xl">🏏</div>}
                </div>
                <span className="absolute left-0 top-0 rounded-full bg-yellow-300 px-2 py-1 text-sm font-black text-slate-950 shadow-md sm:text-lg">#{currentPlayer.player_number}</span>
                {currentPlayer.rtm_team_id && <span className="absolute bottom-0 right-0 rounded-full bg-amber-400 px-2 py-1 text-xs font-black text-slate-950">RTM</span>}
                {currentPlayer.status !== "available" && <AuctionResultTag status={currentPlayer.rtm_team_id ? "rtm" : currentPlayer.status} className="!left-1/2 !right-auto !top-1/2 !-translate-x-1/2 !-translate-y-1/2 !px-3 !py-1 !text-lg sm:!text-2xl" />}
              </div>
              <div className="flex min-h-0 min-w-0 max-w-[30rem] flex-1 flex-col gap-1.5 sm:gap-2">
                <h2 className="auction-theme-accent-gradient break-words rounded-r-xl px-3 py-2 text-base font-black uppercase leading-tight text-white sm:px-5 sm:text-2xl lg:text-3xl">{currentPlayer.full_name}</h2>
                {detailCards.map((detail) => <div key={detail.label} className="auction-theme-panel min-w-0 rounded-r-lg px-3 py-1 text-white sm:px-5">
                  <p className="auction-theme-accent-text text-[9px] font-bold uppercase tracking-wide sm:text-xs">{detail.label}</p>
                  <p className="break-words text-xs font-black uppercase leading-tight sm:text-base lg:text-lg">{detail.value}</p>
                </div>)}
              </div>
            </section> : <section className="auction-projector-info text-center">
              <p className="text-sm font-black uppercase tracking-wider text-yellow-300">{tournament.status === "completed" ? "Auction completed" : "Waiting for next player"}</p>
              <h2 className="mt-3 text-2xl font-black sm:text-4xl">{tournament.status === "completed" ? "Thank you!" : "Get ready"}</h2>
            </section>}
            <aside className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-2 text-center [@media(max-height:700px)]:gap-1">
              {activeTeam ? <>
                <p className="auction-projector-info text-xs font-black uppercase tracking-wider text-white/75">Bidding team</p>
                <TeamMark name={activeTeam.name} logoUrl={activeTeam.logo_url} size="projector" />
                <h2 className="auction-projector-info line-clamp-2 text-sm font-black uppercase text-white sm:text-xl [@media(max-height:550px)]:text-sm">{activeTeam.name}</h2>
              </> : <p className="auction-projector-info text-sm font-bold text-white/75">Waiting for the first bid</p>}
              {currentPlayer && <div className="w-full rounded-lg bg-slate-950/55 px-2 py-2">
                <p className="text-xs font-bold uppercase tracking-wider text-white/75">{currentPlayer.status === "sold" ? "Sold for" : currentPlayer.status === "unsold" ? "Auction result" : "Player bid"}</p>
                <p className="break-words text-2xl font-black leading-tight text-yellow-300 sm:text-4xl lg:text-5xl [@media(max-height:550px)]:text-2xl">{currentPlayer.status === "sold" ? points(currentPlayer.sold_price) : currentPlayer.status === "unsold" ? "UNSOLD" : points(tournament.current_bid ?? getAuctionBasePrice(currentPlayer, categories, tournament.base_price))}</p>
              </div>}
              {activeTeam && <p className="auction-theme-panel px-3 py-1 text-xs font-bold uppercase text-white sm:text-sm">Max bid <span className="text-yellow-300">{teamMaxBid(activeTeam)}</span></p>}
              <div className="flex flex-wrap justify-center gap-1 text-[10px] font-bold uppercase sm:text-xs [@media(max-height:550px)]:text-[9px]">
                {([["Sold", soldPlayers.length, "bg-emerald-700"], ["Unsold", players.filter((player) => player.status === "unsold").length, "bg-rose-700"], ["Available", players.filter((player) => player.status === "available").length, "bg-amber-700"]] as const).map(([label, count, color]) => <span key={label} className={`${color} rounded px-2 py-1 text-white [@media(max-height:550px)]:px-1 [@media(max-height:550px)]:py-0`}>{label} {count}</span>)}
              </div>
            </aside>
          </div>}
          {tab === "live" && tournament.projector_theme === "classic" && <div className="relative grid h-full min-h-0 grid-cols-[minmax(0,0.9fr)_minmax(0,0.95fr)_minmax(0,2.15fr)] items-stretch gap-3 p-3 sm:gap-4 sm:px-5 sm:pb-5">
            <aside aria-label="Bidding team" tabIndex={0} className="auction-theme-glow auction-theme-panel-muted flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-xl p-3 text-center focus-visible:outline-2 focus-visible:outline-yellow-300 sm:p-5 [@media(max-height:700px)]:p-2">
              <div className="my-auto min-w-0">
                <p className="auction-theme-background-text inline-block rounded-md bg-white/85 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] sm:text-sm">Bidding team</p>
                {activeTeam ? <>
                  <div className="auction-theme-panel auction-theme-accent-border mx-auto mt-3 flex w-[min(100%,clamp(6rem,20dvh,12rem))] rounded-2xl border p-1.5 [&>*]:aspect-square [&>*]:h-auto [&>*]:w-full [@media(max-height:700px)]:mt-1 [@media(max-height:700px)]:w-[min(100%,clamp(5.5rem,15dvh,7rem))] [@media(max-height:700px)]:p-1">
                    <TeamMark name={activeTeam.name} logoUrl={activeTeam.logo_url} size="lg" />
                  </div>
                  <h2 className="mt-2 break-words text-base font-black uppercase leading-tight text-yellow-300 [overflow-wrap:anywhere] sm:text-xl [@media(max-height:700px)]:mt-1 [@media(max-height:700px)]:text-sm">{activeTeam.name}</h2>
                  <div className="auction-theme-panel auction-theme-accent-border mt-3 rounded-lg border-l-4 px-2 py-2 [@media(max-height:700px)]:mt-1 [@media(max-height:700px)]:py-1">
                    <p className="auction-theme-accent-text text-[9px] font-bold uppercase tracking-wider sm:text-[10px]">Max bid</p>
                    <p className="mt-1 break-words text-lg font-black leading-tight text-white [overflow-wrap:anywhere] sm:text-2xl [@media(max-height:700px)]:mt-0 [@media(max-height:700px)]:text-base">{teamMaxBid(activeTeam)}</p>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5 [@media(max-height:700px)]:mt-1 [@media(max-height:700px)]:gap-1">
                    {([
                      ["Sold", soldPlayers.length, "bg-emerald-500/70"],
                      ["Unsold", players.filter((player) => player.status === "unsold").length, "bg-rose-600/70"],
                      ["Available", players.filter((player) => player.status === "available").length, "bg-sky-700/65"],
                    ] as const).map(([label, value, color]) => <div key={label} className={`${color} min-w-0 rounded-lg px-1 py-2 text-white [@media(max-height:700px)]:px-0.5 [@media(max-height:700px)]:py-1`}>
                      <p className="text-base font-black leading-none sm:text-xl [@media(max-height:700px)]:text-base">{value}</p>
                      <p className="mt-1 break-words text-[8px] font-black uppercase leading-tight tracking-wide [overflow-wrap:anywhere] sm:text-[9px]">{label}</p>
                    </div>)}
                  </div>
                </> : <p className="mt-4 text-sm font-semibold text-white/75">Waiting for the first bid</p>}
              </div>
            </aside>

            <div className="flex min-h-0 min-w-0 flex-col items-center gap-2 text-center">
              {currentPlayer ? <>
                <div className="auction-theme-panel-muted auction-theme-accent-border w-full shrink-0 rounded-xl border-l-4 px-2 py-2 shadow-md">
                  <p className="auction-theme-accent-text text-[9px] font-black uppercase tracking-[0.16em] sm:text-xs">
                    {currentPlayer.status === "sold" ? "Sold for" : currentPlayer.status === "unsold" ? "Auction result" : "Player bid"}
                  </p>
                  <p className="mt-1 break-words text-xl font-black leading-tight text-yellow-300 [overflow-wrap:anywhere] sm:text-3xl">
                    {currentPlayer.status === "sold" ? points(currentPlayer.sold_price) : currentPlayer.status === "unsold" ? "UNSOLD" : points(tournament.current_bid ?? getAuctionBasePrice(currentPlayer, categories, tournament.base_price))}
                  </p>
                </div>
                <div className="auction-theme-panel-muted auction-theme-accent-border relative min-h-0 w-full flex-1 overflow-hidden rounded-xl border shadow-md">
                  {currentPlayer.photo_url ? <AuctionImage src={currentPlayer.photo_url} alt={currentPlayer.full_name} width={420} height={560} className="h-full w-full object-cover" /> : <div className="flex h-full flex-col items-center justify-center gap-2 p-3">
                    <span className="auction-theme-panel auction-theme-accent-border grid h-16 w-16 place-items-center rounded-2xl border text-4xl sm:h-20 sm:w-20 sm:text-5xl" aria-hidden="true">🏏</span>
                    <span className="auction-theme-accent-text text-[9px] font-bold uppercase tracking-[0.12em] sm:text-xs">Photo unavailable</span>
                  </div>}
                  <p className="auction-projector-info absolute left-2 top-2 text-[9px] font-black uppercase tracking-[0.12em] text-white sm:text-xs">Player #{currentPlayer.player_number}</p>
                  {currentPlayer.rtm_team_id && <div className="absolute right-2 top-2 rounded-full bg-amber-400 px-2 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-slate-950 shadow-md">RTM</div>}
                </div>
              </> : <div className="auction-projector-info my-auto px-2 text-center">
                <p className="auction-theme-accent-text text-xs font-black uppercase tracking-[0.15em]">{tournament.status === "completed" ? "Auction completed" : "Waiting for next player"}</p>
                <h2 className="mt-3 text-2xl font-black sm:text-4xl">{tournament.status === "completed" ? "Thank you!" : "Get ready"}</h2>
                <p className="mt-2 text-xs text-white/75 sm:text-sm">{tournament.status === "completed" ? `${soldPlayers.length} players sold` : "The next player will appear here as soon as the host calls them."}</p>
              </div>}
            </div>

            <section aria-label="Player profile" tabIndex={0} className="@container auction-theme-glow auction-theme-panel-muted flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-xl p-4 focus-visible:outline-2 focus-visible:outline-yellow-300 sm:p-7">
              <div className="my-auto min-w-0">
                <h2 className="auction-theme-background-text inline-block rounded-md bg-white/85 px-4 py-1.5 text-lg font-black uppercase tracking-wide sm:text-2xl">Player profile</h2>
                {currentPlayer ? <>
                  <h3 className="mt-4 break-words text-2xl font-black uppercase leading-tight text-yellow-300 [overflow-wrap:anywhere] sm:text-3xl">{currentPlayer.full_name}</h3>
                  <dl className="mt-4 grid grid-cols-1 gap-2 @min-[18rem]:grid-cols-2 sm:gap-3">
                    {detailCards.map((detail) => (
                      <div key={detail.label} className="auction-theme-panel auction-theme-accent-border min-w-0 rounded-lg border-l-4 px-3 py-2 sm:px-4">
                        <dt className="auction-theme-accent-text text-[10px] font-bold uppercase tracking-[0.13em] sm:text-xs">{detail.label}</dt>
                        <dd className="mt-1 break-words text-sm font-black uppercase leading-tight text-white [overflow-wrap:anywhere] sm:text-lg">{detail.value}</dd>
                      </div>
                    ))}
                  </dl>
                </> : <p className="mt-4 text-sm text-white/70">Player profile will appear when the next player is called.</p>}
              </div>
            </section>

            {currentPlayer && currentPlayer.status !== "available" && <div className="pointer-events-none absolute left-[30%] top-1/2 z-30 -translate-x-1/2 -translate-y-1/2"><AuctionResultTag status={currentPlayer.rtm_team_id ? "rtm" : currentPlayer.status} className="!right-auto !left-1/2 !top-1/2 !-translate-x-1/2 !-translate-y-1/2" /></div>}
          </div>}

          {showingTeamList && <div className="flex h-full min-h-0 flex-col">
            <div className={`grid min-h-0 flex-1 auto-rows-[minmax(9rem,1fr)] grid-cols-2 gap-2 overflow-y-auto ${teams.length > 6 ? "md:grid-cols-3 xl:grid-cols-4" : "xl:grid-cols-3"}`}>
              {teams.map((team) => {
                const roster = soldPlayers.filter((player) => player.sold_team_id === team.id);
                const spent = tournament.points_per_team - team.points_remaining;
                const currentMax = teamMaxBid(team);
                return <button type="button" key={team.id} aria-label={`View ${team.name} squad`} onClick={() => setSelectedTeamId(team.id)} className="flex min-h-0 flex-col justify-center gap-2 overflow-hidden rounded-[1rem] bg-slate-950/20 p-3 text-left backdrop-blur-[1px] transition hover:bg-slate-950/40 focus-visible:outline-2 focus-visible:outline-yellow-300 sm:p-4">
                  <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                    <TeamMark name={team.name} logoUrl={team.logo_url} size="md" />
                    <p className="line-clamp-2 min-w-0 flex-1 break-words text-sm font-black uppercase leading-tight sm:text-base">{team.name}</p>
                    <div className="shrink-0 text-right">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-white/70">Balance</p>
                      <p className="text-base font-black text-orange-300 sm:text-xl">{points(team.points_remaining)}</p>
                    </div>
                  </div>
                  <div className="grid w-full grid-cols-3 gap-1.5">
                    {([["Players", roster.length, "auction-theme-accent-text"], ["Spent", points(spent), "text-white"], ["Max bid", currentMax, "text-amber-200"]] as const).map(([label, value, color]) => <div key={label} className="min-w-0 rounded-lg border border-white/10 bg-slate-950/35 px-1.5 py-1 text-center sm:px-2">
                      <p className="text-[9px] font-bold uppercase tracking-wide text-white/65">{label}</p>
                      <p className={`break-all text-xs font-black leading-tight sm:text-sm ${color}`}>{value}</p>
                    </div>)}
                  </div>
                </button>;
              })}
            </div>
          </div>}

          {(tab === "players" || selectedTeam) && <div className="flex h-full min-h-0 flex-col">
            {selectedTeam && <div className="auction-theme-panel-deep mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 px-2 py-1.5 sm:px-3">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <button type="button" onClick={() => setSelectedTeamId(null)} className="shrink-0 rounded-lg bg-white/15 px-3 py-2 text-xs font-bold hover:bg-white/25">← Back to teams</button>
                <TeamMark name={selectedTeam.name} logoUrl={selectedTeam.logo_url} size="sm" />
                <h2 className="min-w-0 truncate text-lg font-black sm:text-2xl">{selectedTeam.name}</h2>
              </div>
              <div className="flex shrink-0 items-stretch gap-2 text-center">
                <div className="auction-theme-accent-border auction-theme-accent-background rounded-lg border px-3 py-1"><p className="auction-theme-accent-text text-[9px] font-bold uppercase tracking-wide">Squad size</p><p className="text-sm font-black text-white sm:text-lg">{displayedPlayers.length}/{tournament.max_squad_size}</p></div>
                <div className="rounded-lg border border-amber-300/30 bg-amber-950/60 px-3 py-1"><p className="text-[9px] font-bold uppercase tracking-wide text-amber-100">Balance</p><p className="text-sm font-black text-yellow-300 sm:text-lg">{points(selectedTeam.points_remaining)}</p></div>
              </div>
            </div>}
            {!selectedTeam && <div className="auction-theme-panel-muted relative z-10 mb-2 flex shrink-0 flex-wrap items-center gap-2 rounded-xl p-2">
              {([["all", "All"], ["sold", "Sold"], ["unsold", "Unsold"], ["available", "Avl"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={filterStatus === value} onClick={() => { setFilterStatus(value); resetPlayerScroll(); }} className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase sm:text-xs ${filterStatus === value ? "bg-yellow-400 text-slate-950" : "bg-slate-950/35 text-white hover:bg-slate-950/55"}`}>{label}</button>)}
              <ViewerSelect label="Filter players by category" value={filterCategory} onChange={(value) => { setFilterCategory(value); resetPlayerScroll(); }} options={[
                { value: "", label: "All categories" },
                ...categoryValues.map((category) => ({ value: category, label: category })),
              ]} />
              <PlayerSearch value={search} onChange={(value) => { setSearch(value); resetPlayerScroll(); }} placeholder="Search players…" className="min-w-28 flex-1" />
              <p aria-live="polite" className="rounded-lg bg-slate-950/35 px-3 py-2 text-xs font-bold text-white">Players: {displayedPlayers.length} / {players.length}</p>
            </div>}
            {selectedTeam && displayedPlayers.length === 0 && <div className="flex min-h-0 flex-1 items-center justify-center">
              <div className="auction-theme-panel-gradient flex flex-col items-center gap-3 rounded-2xl border border-white/20 px-8 py-8 text-center shadow-lg backdrop-blur-sm">
                <TeamMark name={selectedTeam.name} logoUrl={selectedTeam.logo_url} size="lg" />
                <div><p className="auction-theme-accent-text text-[10px] font-black uppercase tracking-[0.18em]">Squad update</p><p className="mt-1 text-lg font-black sm:text-2xl">No players picked yet</p></div>
              </div>
            </div>}
            {(!selectedTeam || displayedPlayers.length > 0) && <div id={selectedTeam ? undefined : "projector-player-list"} ref={selectedTeam ? undefined : playerListRef} role="region" aria-label={selectedTeam ? "Team squad" : "Player list"} tabIndex={0} className={`grid min-h-0 flex-1 auto-rows-max content-start grid-cols-2 gap-2 overflow-y-auto ${selectedTeam ? "sm:grid-cols-3" : "xl:grid-cols-4"}`}>
              {displayedPlayers.map((player) => {
                if (selectedTeam) return <article key={player.id} className="relative flex min-h-36 items-center gap-3 overflow-hidden rounded-xl border border-white/20 bg-slate-950/55 p-3 shadow-lg backdrop-blur-sm sm:gap-4">
                  <span className="absolute left-1 top-1 z-10 rounded-md bg-emerald-600 px-2 py-1 text-[10px] font-black text-white shadow-md sm:text-xs">#{player.player_number}</span>
                  {player.photo_url ? <AuctionImage src={player.photo_url} alt={player.full_name} width={160} height={160} className="h-20 w-20 shrink-0 rounded-lg border-2 border-white/40 object-cover sm:h-[min(16dvh,8vw,128px)] sm:w-[min(16dvh,8vw,128px)]" /> : <span className="grid h-20 w-20 shrink-0 place-items-center rounded-lg border-2 border-white/30 bg-white/10 text-3xl sm:h-[min(16dvh,8vw,128px)] sm:w-[min(16dvh,8vw,128px)]">🏏</span>}
                  <div className="min-w-0">
                    <h3 className="line-clamp-2 text-sm font-black uppercase leading-tight sm:text-lg">{player.full_name}</h3>
                    <p className="mt-1 text-xs font-bold uppercase text-white/75">Points: <span className="auction-theme-accent-text text-base font-black">{points(player.sold_price)}</span></p>
                    <div className="mt-1 text-[10px] font-bold uppercase leading-snug text-white/90 sm:text-xs">
                      {playerDetails(player, tournament.projector_player_fields, tournament.show_player_category).map((detail) => <p key={detail.label} className="truncate" title={`${detail.label}: ${detail.value}`}><span className={detail.label === "Category" ? "auction-theme-accent-text" : "sr-only"}>{detail.label}: </span>{detail.value}</p>)}
                    </div>
                  </div>
                </article>;
                return <PlayerCard key={player.id} player={player} teams={teams} rtmEnabled={tournament.rtm_enabled !== false} playerFields={tournament.projector_player_fields} showCategory={tournament.show_player_category} />;
              })}
            </div>}
          </div>}
        </section>
        <footer className="auction-theme-panel-gradient flex h-[14dvh] min-h-[88px] max-h-[140px] shrink-0 items-center gap-3 px-3 shadow-[0_-8px_24px_rgba(56,189,248,0.2)] sm:gap-5 sm:px-6">
          <div className="flex shrink-0 flex-col items-center gap-1">
          <nav aria-label="Projector controls" className="flex shrink-0 items-center gap-1 rounded-full bg-slate-950/50 p-1.5 backdrop-blur-sm sm:gap-2">
            {([
              ["live", "A"],
              ["teams", "T"],
              ["players", "P"],
              ["fullscreen", "F"],
            ] as const).map(([key, label]) => <button key={key} onClick={() => { if (key === "fullscreen") { void toggleFullscreen(); return; } setTab(key); setSelectedTeamId(null); }} aria-label={key === "live" ? "Live auction" : key === "teams" ? "Teams" : key === "players" ? "Players" : "Fullscreen"} className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-black uppercase transition sm:h-10 sm:w-10 ${key === "fullscreen" ? "bg-orange-400 text-slate-950 shadow-none" : tab === key ? "bg-orange-400 text-slate-950 shadow-none" : "bg-slate-800/70 text-white/90 hover:bg-slate-700"}`}>{label}</button>)}
          </nav>
          <DeveloperWatermark compact prominent />
          </div>
          <section aria-label="Auction summary" className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 [@media(min-width:1024px)_and_(max-height:700px)]:gap-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h2 className="auction-theme-accent-text flex shrink-0 items-center gap-2 text-[10px] font-black uppercase tracking-[0.16em] sm:text-xs"><span aria-hidden="true" className="hidden h-2 w-2 rounded-full bg-current shadow-[0_0_10px_rgba(103,232,249,0.8)] lg:block" />Auction summary</h2>
              <p className="min-w-0 truncate text-[10px] font-semibold text-white sm:text-xs lg:rounded-full lg:border lg:border-white/10 lg:bg-slate-950/35 lg:px-3">
                {highestSoldPlayer
                  ? <>Top sold: <span className="font-black text-yellow-300">{highestSoldPlayer.full_name}</span> · <span className="font-black">{points(highestSoldPlayer.sold_price)}</span>{highestSoldTeam ? ` · ${highestSoldTeam.name}` : ""}</>
                  : "Top sold: No players sold yet"}
              </p>
            </div>
            {teamSummaries.length ? <div className="sponsor-strip min-w-0" style={{ containerType: "inline-size" }} role="region" aria-label="Team balances and squads" tabIndex={movingTeamSummary ? 0 : undefined}>
              <div className={movingTeamSummary ? "sponsor-strip-track" : "w-full"} style={movingTeamSummary ? { animationDuration: `${teamSummaries.length * 12}s` } : undefined}>
                {(movingTeamSummary ? [false, true] : [false]).map((duplicate) => <div key={String(duplicate)} className={movingTeamSummary ? `sponsor-strip-group${duplicate ? " sponsor-strip-duplicate" : ""}` : "flex w-full items-stretch gap-2"} aria-hidden={duplicate || undefined}>
                  {teamSummaries.map(({ team, squadSize }) => <div key={team.id} style={movingTeamSummary ? { flex: "0 0 calc((100cqw - 1.5rem) / 4)" } : undefined} className={`auction-theme-panel-gradient flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 lg:rounded-xl lg:border lg:border-white/15 lg:shadow-[0_4px_14px_rgba(2,6,23,0.25)] ${movingTeamSummary ? "" : "flex-1"}`}>
                    <div className="shrink-0 lg:rounded-lg lg:ring-1 lg:ring-white/25" title={team.name}><TeamMark name={team.name} logoUrl={team.logo_url} size="md" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="hidden truncate text-[10px] font-black uppercase leading-tight tracking-wide text-white lg:block">{team.name}</p>
                      <div className="auction-theme-accent-text flex items-center justify-between gap-1 text-[8px] font-bold uppercase tracking-wide text-white/70 sm:text-[9px]">
                        <span>Balance</span><span className="text-sm font-black text-yellow-300 sm:text-base lg:leading-tight">{points(team.points_remaining)}</span>
                      </div>
                      <div className="auction-theme-accent-text mt-1 flex items-center justify-between gap-1 text-[8px] font-bold uppercase tracking-wide text-white/70 sm:text-[9px] lg:mt-0">
                        <span>Squad</span><span className="font-black text-white lg:rounded-full lg:bg-white/10 lg:px-1.5 lg:text-sm lg:leading-none">{squadSize}/{tournament.max_squad_size}</span>
                      </div>
                    </div>
                  </div>)}
                  </div>
                )}
              </div>
            </div> : <p className="text-xs text-white/70">No teams configured.</p>}
          </section>
        </footer>
        </div>
        {error && <p role="alert" className="fixed bottom-2 left-2 right-2 rounded-lg bg-red-950/90 px-4 py-2 text-sm font-bold text-white">{error}</p>}
      </div>
    </main>
  );
}
