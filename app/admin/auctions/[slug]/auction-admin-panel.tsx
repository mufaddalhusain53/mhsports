"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as XLSX from "xlsx";
import AuctionImage from "@/app/components/AuctionImage";
import AuctionResultTag from "@/app/auction/AuctionResultTag";
import TeamMark from "@/app/auction/TeamMark";
import ViewerSelect from "@/app/auction/ViewerSelect";
import { sortSponsors } from "@/lib/auction/sponsors";
import { getAuctionBasePrice, getAuctionSoldCounts, getAuctionTeamMaxBid, getAuctionTeamReserve, isAuctionCategoryFull, upsertAuctionCategory } from "@/lib/auction/pricing";
import { AUCTION_DOMAIN, getAuctionOrigin } from "@/lib/auction/domains";
import { AUCTION_COLOR_THEME_OPTIONS, type AuctionColorTheme } from "@/lib/auction/color-theme";
import { PROJECTOR_PLAYER_FIELDS, type ProjectorPlayerField } from "@/lib/auction/projector-fields";
import type { ProjectorTheme } from "@/lib/auction/projector-theme";
import type { ViewerSquadView } from "@/lib/auction/viewer-squad-view";
import { supabase } from "@/lib/supabase/client";
import { isWhatsAppTemplateLanguage, type WhatsAppTemplateLanguage } from "@/lib/whatsapp/template-language";

type Team = { id: string; name: string; slug: string; logo_url: string | null; points_remaining: number; rtm_count: number };
type Player = {
  id: string; player_number: number; full_name: string; category: string; category_id: string; role: string | null;
  age: number | null; batting_style: string | null; bowling_style: string | null; previous_team: string | null; photo_url: string | null;
  status: "available" | "sold" | "unsold"; sold_team_id: string | null; sold_price: number | null; rtm_team_id: string | null; is_on_hold: boolean;
};
type Sponsor = { id: string; name: string; sponsor_title: string | null; logo_url: string | null; website_url: string | null; display_order: number };
type AuctionCategory = { id: string; name: string; base_price: number; min_players: number; max_players: number };
type IncrementRule = { from: number; increment: number };
const whatsappPhoneNumberIds = {
  live: "1447029281830791",
  test: "1541823812340897",
} as const;
type Tournament = {
  id: string; slug: string; name: string; status: string; auction_mode: "trial" | "live"; scheduled_date: string | null; rtm_enabled: boolean; whatsapp_notifications_enabled: boolean; whatsapp_phone_number_id: string | null; whatsapp_template_name: string | null; whatsapp_template_language: WhatsAppTemplateLanguage; points_per_team: number; base_price: number;
  bid_increment: number; bid_increment_rules: IncrementRule[]; min_squad_size: number; max_squad_size: number; current_player_id: string | null;
  current_bid: number | null; current_bid_team_id: string | null; background_url: string | null;
  tournament_logo_url: string | null; organizer_logo_urls: string[]; projector_player_fields: ProjectorPlayerField[]; show_player_category: boolean; projector_theme: ProjectorTheme; color_theme: AuctionColorTheme; viewer_squad_view: ViewerSquadView;
};
type AuctionData = { tournament: Tournament; teams: Team[]; players: Player[]; sponsors: Sponsor[]; categories: AuctionCategory[] };
type PlayerFormData = Omit<Player, "category_id" | "status" | "sold_team_id" | "sold_price" | "rtm_team_id" | "is_on_hold"> & { whatsapp_number: string };
type TeamFormData = Pick<Team, "id" | "name" | "logo_url" | "rtm_count">;
type SponsorFormData = Sponsor;
type CategoryFormData = { id: string; name: string; basePrice: string; minPlayers: string; maxPlayers: string };
type SetupTab = "overview" | "rules" | "teams" | "players" | "branding" | "sponsors";
const setupTabs: { id: SetupTab; label: string; description: string }[] = [
  { id: "overview", label: "Overview", description: "Tournament snapshot" },
  { id: "rules", label: "Categories & Rules", description: "Prices and limits" },
  { id: "teams", label: "Teams", description: "Manage franchises" },
  { id: "players", label: "Players", description: "Import and edit" },
  { id: "branding", label: "Branding", description: "Logos and imagery" },
  { id: "sponsors", label: "Sponsors", description: "Partners and order" },
];
type SaleTestOutcome = "pending" | "sending" | "accepted" | "rejected" | "uncertain" | "no_consent" | "no_number" | "contact_error" | "disabled" | "settings_error";
type SaleTestStatus = {
  enabled: boolean; configurationError: string | null;
  tests: { id: string; player_id: string; status: SaleTestOutcome; created_at: string }[];
};
const whatsappStatusStyles: Record<SaleTestOutcome, { label: string; className: string }> = {
  accepted: { label: "Accepted by Meta", className: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Rejected", className: "bg-rose-50 text-rose-700" },
  uncertain: { label: "Check WhatsApp", className: "bg-amber-50 text-amber-800" },
  pending: { label: "Queued", className: "bg-sky-50 text-sky-700" },
  sending: { label: "Sending…", className: "bg-sky-50 text-sky-700" },
  no_consent: { label: "No consent", className: "bg-slate-100 text-slate-600" },
  no_number: { label: "No number", className: "bg-slate-100 text-slate-600" },
  contact_error: { label: "Contact error", className: "bg-rose-50 text-rose-700" },
  disabled: { label: "Disabled", className: "bg-slate-100 text-slate-600" },
  settings_error: { label: "Settings error", className: "bg-rose-50 text-rose-700" },
};

function WhatsappStatusBadge({ status }: { status?: SaleTestOutcome }) {
  const style = status && whatsappStatusStyles[status];
  if (!style) return <span aria-label="No WhatsApp message recorded" className="text-slate-400">—</span>;
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${style.className}`}>{style.label}</span>;
}

function PlayerName({ player }: { player: Player }) {
  const [failedPhoto, setFailedPhoto] = useState(false);
  const initials = player.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <span className="flex items-center gap-3">
    {player.photo_url && !failedPhoto
      ? <AuctionImage src={player.photo_url} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-100 object-cover object-top" onError={() => setFailedPhoto(true)} />
      : <span aria-hidden={failedPhoto ? undefined : true} aria-label={failedPhoto ? "Player photo could not be loaded" : undefined} title={failedPhoto ? "Player photo could not be loaded" : undefined} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{initials}</span>}
    <span>{player.full_name}</span>
  </span>;
}

const inputClass = "mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20";
const buttonClass = "rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50";
const overviewInputClass = "mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20";
const overviewButtonClass = "min-h-11 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50";
const subscribeToOrigin = () => () => {};
const getPublicOrigin = () => getAuctionOrigin(window.location.hostname, window.location.origin);
const getServerPublicOrigin = () => `https://${AUCTION_DOMAIN}`;

function ClipboardIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
    <path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="8" y="2" width="8" height="6" rx="2" />
    <path d="M8 12h8M8 16h8" />
  </svg>;
}

function SetupTabIcon({ tab }: { tab: SetupTab }) {
  const paths: Record<SetupTab, React.ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    rules: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none" /><circle cx="15" cy="17" r="2" fill="currentColor" stroke="none" /></>,
    teams: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5v1" /></>,
    players: <><rect x="4" y="3" width="16" height="18" rx="2" /><circle cx="12" cy="9" r="2.5" /><path d="M8 17a4 4 0 0 1 8 0" /></>,
    branding: <><circle cx="12" cy="12" r="9" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M8 8l2 2M14 14l2 2" /></>,
    sponsors: <><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">{paths[tab]}</svg>;
}

function OverviewSection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <details className="group overflow-hidden rounded-[22px] border border-slate-200/80 bg-white shadow-[0_8px_30px_-20px_rgba(15,23,42,0.2)] transition hover:border-orange-200 hover:shadow-md">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-orange-600 [&::-webkit-details-marker]:hidden sm:px-6">
      <span className="flex min-w-0 items-center gap-4"><span aria-hidden="true" className="h-11 w-1 shrink-0 rounded-full bg-gradient-to-b from-orange-400 to-orange-600" /><span><span className="block text-base font-black text-slate-900">{title}</span><span className="mt-1 block text-sm text-slate-500">{description}</span></span></span>
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-xl font-bold text-orange-700 transition group-open:rotate-45">+</span>
    </summary>
    <div className="grid gap-3 border-t border-slate-100 bg-slate-50/70 p-4 sm:p-5">{children}</div>
  </details>;
}

function OverviewSetting({ title, description, icon, children }: { title: string; description: string; icon: SetupTab | "message"; children: React.ReactNode }) {
  return <section className="grid gap-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_20px_-18px_rgba(15,23,42,0.35)] sm:p-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-8">
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-700">
        {icon === "message" ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M5 18 3 21l.7-5A8 8 0 1 1 7 19z" /><path d="M8 11h8M8 14h5" /></svg> : <SetupTabIcon tab={icon} />}
      </span>
      <div className="min-w-0"><h2 className="text-base font-black text-slate-900">{title}</h2><p className="mt-1 text-sm leading-6 text-slate-500">{description}</p></div>
    </div>
    <div className="min-w-0">{children}</div>
  </section>;
}

function incrementRulesFor(tournament: Tournament): IncrementRule[] {
  const rules = Array.isArray(tournament.bid_increment_rules) ? tournament.bid_increment_rules : [];
  return rules.length ? rules : [{ from: 0, increment: tournament.bid_increment }];
}

function incrementForBid(tournament: Tournament, bid: number) {
  return incrementRulesFor(tournament).filter((rule) => rule.from <= bid).at(-1)?.increment ?? tournament.bid_increment;
}

function normalizedHeader(value: unknown) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function field(row: Record<string, unknown>, aliases: string[]) {
  const keys = Object.keys(row);
  const key = keys.find((candidate) => aliases.includes(normalizedHeader(candidate)));
  return key ? String(row[key] ?? "").trim() : "";
}

function optionalField(row: Record<string, unknown>, aliases: string[]) {
  const key = Object.keys(row).find((candidate) => aliases.includes(normalizedHeader(candidate)));
  return key === undefined ? undefined : String(row[key] ?? "").trim();
}

function playerImportRow(row: Record<string, unknown>, index: number) {
  const playerNumber = field(row, ["playernumber", "playerno", "number", "jerseynumber", "sno", "serialnumber"]) || String(index + 1);
  const firstName = field(row, ["firstname", "givenname"]);
  const lastName = field(row, ["lastname", "surname", "familyname"]);
  const role = field(row, ["role", "playerrole"]);
  return {
    player_number: Number(playerNumber),
    full_name: field(row, ["fullname", "playername", "name", "player"]) || `${firstName} ${lastName}`.trim(),
    category: field(row, ["category", "grade", "group", "auctioncategory", "type"]) || role,
    role,
    age: field(row, ["age", "playerage"]) ? Number(field(row, ["age", "playerage"])) : null,
    batting_style: field(row, ["battingstyle", "battinghand"]),
    bowling_style: field(row, ["bowlingstyle", "bowlingtype"]),
    previous_team: field(row, ["previousteam", "season1team", "currentteam", "team"]),
    photo_url: field(row, ["photourl", "photo", "imageurl", "playerphoto", "playerlink"]),
    whatsapp_number: optionalField(row, ["whatsappnumber"]),
    player_consent: optionalField(row, ["playerconsent"]),
  };
}

export default function AuctionAdminPanel({ slug, view = "setup" }: { slug: string; view?: "setup" | "run" }) {
  const publicOrigin = useSyncExternalStore(subscribeToOrigin, getPublicOrigin, getServerPublicOrigin);
  const [data, setData] = useState<AuctionData | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (error || !message) return;
    const timer = window.setTimeout(() => setMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [error, message]);
  const [busy, setBusy] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamLogo, setTeamLogo] = useState("");
  const [teamRTM, setTeamRTM] = useState("0");
  const [tournamentName, setTournamentName] = useState("");
  const [backgroundUrl, setBackgroundUrl] = useState("");
  const [tournamentLogoUrl, setTournamentLogoUrl] = useState("");
  const [organizerLogoUrls, setOrganizerLogoUrls] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState("");
  const [whatsappTemplateName, setWhatsappTemplateName] = useState("");
  const [whatsappTemplateLanguage, setWhatsappTemplateLanguage] = useState<WhatsAppTemplateLanguage | "">("en_US");
  const [saleTestStatus, setSaleTestStatus] = useState<SaleTestStatus | null>(null);
  const [saleTestError, setSaleTestError] = useState("");
  const [saleTestLoading, setSaleTestLoading] = useState(false);
  const [whatsappNotificationsEnabled, setWhatsappNotificationsEnabled] = useState(false);
  const [rtmEnabled, setRtmEnabled] = useState(true);
  const [projectorFields, setProjectorFields] = useState<ProjectorPlayerField[]>(() => PROJECTOR_PLAYER_FIELDS.map((field) => field.id));
  const [showPlayerCategory, setShowPlayerCategory] = useState(true);
  const [projectorTheme, setProjectorTheme] = useState<ProjectorTheme>("classic");
  const [colorTheme, setColorTheme] = useState<AuctionColorTheme>("blue");
  const [viewerSquadView, setViewerSquadView] = useState<ViewerSquadView>("cards");
  const [setupTab, setSetupTab] = useState<SetupTab>("overview");
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorTitle, setSponsorTitle] = useState("");
  const [sponsorLogo, setSponsorLogo] = useState("");
  const [sponsorWebsite, setSponsorWebsite] = useState("");
  const [incrementRules, setIncrementRules] = useState<IncrementRule[]>([]);
  const [categoryForm, setCategoryForm] = useState<CategoryFormData>({ id: "", name: "", basePrice: "0", minPlayers: "0", maxPlayers: "25" });
  const [selectionMode, setSelectionMode] = useState("random");
  const [selectionCategory, setSelectionCategory] = useState("");
  const [appliedSelectionMode, setAppliedSelectionMode] = useState("random");
  const [appliedSelectionCategory, setAppliedSelectionCategory] = useState("");
  const [playerPoolFilter, setPlayerPoolFilter] = useState("");
  const [playerPoolSearchMode, setPlayerPoolSearchMode] = useState<"name" | "number">("name");
  const [whatsappFilter, setWhatsappFilter] = useState<"all" | "accepted" | "rejected" | "not_sent">("all");
  const [playerPoolExpanded, setPlayerPoolExpanded] = useState(false);
  const [bidDraft, setBidDraft] = useState<{ key: string; value: string } | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<PlayerFormData | null>(null);
  const [originalPlayerPhone, setOriginalPlayerPhone] = useState("");
  const [editingTeam, setEditingTeam] = useState<TeamFormData | null>(null);
  const [editingSponsor, setEditingSponsor] = useState<SponsorFormData | null>(null);
  const [pendingReauctionPlayer, setPendingReauctionPlayer] = useState<Player | null>(null);
  const [pendingRTMPlayer, setPendingRTMPlayer] = useState<Player | null>(null);
  const [pendingDeleteTeam, setPendingDeleteTeam] = useState<Team | null>(null);
  const [pendingDeleteSponsor, setPendingDeleteSponsor] = useState<Sponsor | null>(null);
  const [pendingDeletePlayer, setPendingDeletePlayer] = useState<Player | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetPin, setResetPin] = useState("");
  const [pendingMode, setPendingMode] = useState<"trial" | "live" | null>(null);
  const [modePin, setModePin] = useState("");
  const [pendingBids, setPendingBids] = useState(0);
  const bidQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingBidCount = useRef(0);
  const failedBidQueue = useRef(false);

  const load = useCallback(async () => {
    setBidDraft(null);
    const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load auction.");
    setData(result);
    setTournamentName(result.tournament.name);
    setBackgroundUrl(result.tournament.background_url ?? "");
    setTournamentLogoUrl(result.tournament.tournament_logo_url ?? "");
    setOrganizerLogoUrls((result.tournament.organizer_logo_urls ?? []).join("\n"));
    setScheduledDate(result.tournament.scheduled_date ?? "");
    setRtmEnabled(result.tournament.rtm_enabled);
    setWhatsappNotificationsEnabled(result.tournament.whatsapp_notifications_enabled === true);
    setWhatsappPhoneNumberId(result.tournament.whatsapp_phone_number_id ?? "");
    setWhatsappTemplateName(result.tournament.whatsapp_template_name ?? "");
    if (isWhatsAppTemplateLanguage(result.tournament.whatsapp_template_language)) {
      setWhatsappTemplateLanguage(result.tournament.whatsapp_template_language);
    } else {
      setWhatsappTemplateLanguage("");
      setError("WhatsApp template language is unavailable. Apply the latest database migration.");
    }
    setProjectorFields(result.tournament.projector_player_fields);
    setShowPlayerCategory(result.tournament.show_player_category);
    setProjectorTheme(result.tournament.projector_theme);
    setColorTheme(result.tournament.color_theme ?? "blue");
    setViewerSquadView(result.tournament.viewer_squad_view);
    setIncrementRules(incrementRulesFor(result.tournament));
  }, [slug]);

  const loadSaleTestStatus = useCallback(async () => {
    setSaleTestLoading(true);
    setSaleTestError("");
    try {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}/whatsapp-test`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load WhatsApp status.");
      setSaleTestStatus(result);
    } catch (reason) {
      setSaleTestError(reason instanceof Error ? reason.message : "Unable to load WhatsApp status.");
    } finally {
      setSaleTestLoading(false);
    }
  }, [slug]);

  const whatsappEnabled = data?.tournament.whatsapp_notifications_enabled === true;
  const soldCount = data?.players.filter((player) => player.status === "sold").length ?? 0;
  const whatsappByPlayer = new Map((saleTestStatus?.tests ?? []).map((test) => [test.player_id, test.status]));
  const whatsappInFlight = saleTestStatus?.tests.some((test) => test.status === "pending" || test.status === "sending") ?? false;

  // Sale messages are dispatched just after a sale commits, so look again shortly after the sold count changes.
  useEffect(() => {
    if (!whatsappEnabled) return;
    const timers = [2500, 6000, 12000].map((delay) => window.setTimeout(() => void loadSaleTestStatus(), delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [whatsappEnabled, soldCount, loadSaleTestStatus]);

  useEffect(() => {
    if (!whatsappEnabled || !whatsappInFlight) return;
    const timer = window.setInterval(() => void loadSaleTestStatus(), 5000);
    return () => window.clearInterval(timer);
  }, [whatsappEnabled, whatsappInFlight, loadSaleTestStatus]);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/auctions/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load auction.");
        if (active) {
          setData(result);
          setTournamentName(result.tournament.name);
          setBackgroundUrl(result.tournament.background_url ?? "");
          setTournamentLogoUrl(result.tournament.tournament_logo_url ?? "");
          setOrganizerLogoUrls((result.tournament.organizer_logo_urls ?? []).join("\n"));
          setScheduledDate(result.tournament.scheduled_date ?? "");
          setRtmEnabled(result.tournament.rtm_enabled);
          setWhatsappNotificationsEnabled(result.tournament.whatsapp_notifications_enabled === true);
          setWhatsappPhoneNumberId(result.tournament.whatsapp_phone_number_id ?? "");
          setWhatsappTemplateName(result.tournament.whatsapp_template_name ?? "");
          if (isWhatsAppTemplateLanguage(result.tournament.whatsapp_template_language)) {
            setWhatsappTemplateLanguage(result.tournament.whatsapp_template_language);
          } else {
            setWhatsappTemplateLanguage("");
            setError("WhatsApp template language is unavailable. Apply the latest database migration.");
          }
          setProjectorFields(result.tournament.projector_player_fields);
          setShowPlayerCategory(result.tournament.show_player_category);
          setProjectorTheme(result.tournament.projector_theme);
          setColorTheme(result.tournament.color_theme ?? "blue");
          setViewerSquadView(result.tournament.viewer_squad_view);
          setIncrementRules(incrementRulesFor(result.tournament));
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load auction.");
      });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!data?.tournament.id) return;
    const tournamentId = data.tournament.id;
    const channel = supabase.channel(`admin-auction-${tournamentId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "auction_tournaments", filter: `slug=eq.${slug}` }, ({ new: row }) => {
        setBidDraft(null);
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
        const row = change.new as AuctionCategory;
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

  const availablePlayers = useMemo(() => (data?.players ?? []).filter((player) => player.status === "available"), [data?.players]);
  const selectablePlayers = useMemo(() => availablePlayers.filter((player) => !player.is_on_hold), [availablePlayers]);
  const soldCountsByTeam = useMemo(() => getAuctionSoldCounts(data?.players ?? []), [data?.players]);
  const playerCategories = useMemo(() => Array.from(new Set((data?.players ?? []).map((player) => player.category))).sort(), [data?.players]);
  const currentPlayer = data?.players.find((player) => player.id === data.tournament.current_player_id);
  const currentCategory = data?.categories.find((category) => category.id === currentPlayer?.category_id);
  const currentTeam = data?.teams.find((team) => team.id === data.tournament.current_bid_team_id);
  const soldTeam = currentPlayer && currentPlayer.status === "sold" && currentPlayer.sold_team_id
    ? data?.teams.find((team) => team.id === currentPlayer.sold_team_id) ?? null
    : null;
  const soldPlayers = useMemo(
    () => Array.from(soldCountsByTeam.counts.values()).reduce((total, count) => total + count, 0),
    [soldCountsByTeam]
  );
  const unsoldPlayers = useMemo(() => (data?.players ?? []).filter((player) => player.status === "unsold").length, [data?.players]);
  const queuePlayers = useMemo(() => (data?.players ?? []).filter((player) => !appliedSelectionCategory || player.category === appliedSelectionCategory), [data?.players, appliedSelectionCategory]);
  const queueUnsoldPlayers = queuePlayers.filter((player) => player.status === "unsold").length;
  const queueCompleted = queuePlayers.length > 0 && queuePlayers.every((player) => player.status === "sold" || player.status === "unsold");
  const canSelectNextPlayer = useMemo(() => {
    const pool = selectablePlayers.filter((player) => player.id !== currentPlayer?.id);
    const candidates = appliedSelectionCategory ? pool.filter((player) => player.category === appliedSelectionCategory) : pool;
    return candidates.length > 0;
  }, [selectablePlayers, currentPlayer?.id, appliedSelectionCategory]);
  const queueSettingsDirty = selectionMode !== appliedSelectionMode || selectionCategory !== appliedSelectionCategory;
  const filteredPlayerPool = useMemo(() => {
    const query = playerPoolFilter.trim().toLowerCase();
    return (data?.players ?? []).filter((player) => {
      if (whatsappFilter !== "all") {
        const outcome = saleTestStatus?.tests.find((test) => test.player_id === player.id)?.status;
        if (whatsappFilter === "not_sent" ? outcome === "accepted" || outcome === "rejected" : outcome !== whatsappFilter) return false;
      }
      if (!query) return true;
      if (playerPoolSearchMode === "number") {
        return String(player.player_number).includes(query);
      }
      return player.full_name.toLowerCase().includes(query);
    });
  }, [data?.players, playerPoolFilter, playerPoolSearchMode, whatsappFilter, saleTestStatus]);
  const currentBasePrice = data ? getAuctionBasePrice(currentPlayer, data.categories, data.tournament.base_price) : 0;
  const nextBid = data?.tournament.current_bid == null
    ? currentBasePrice
    : Math.round((data.tournament.current_bid + incrementForBid(data.tournament, data.tournament.current_bid)) * 100) / 100;
  function reserveForTeam(team: Team, categoryId = currentPlayer?.category_id) {
    if (!data) return 0;
    return getAuctionTeamReserve(team.id, categoryId, data.categories, data.tournament.min_squad_size, soldCountsByTeam);
  }
  function categoryLimitReached(team: Team, categoryId = currentPlayer?.category_id) {
    return isAuctionCategoryFull(team.id, categoryId, data?.categories ?? [], soldCountsByTeam);
  }
  function maximumBidForTeam(team: Team) {
    if (!data) return 0;
    return getAuctionTeamMaxBid(team, currentPlayer, data.categories, data.tournament, soldCountsByTeam);
  }

  const bidDraftKey = `${currentPlayer?.id ?? ""}:${data?.tournament.current_bid ?? "opening"}`;
  const bidAmount = bidDraft?.key === bidDraftKey ? bidDraft.value : String(nextBid ?? "");
  const minimumSelectableBid = data?.tournament.current_bid == null
    ? (nextBid ?? 0)
    : currentBasePrice;
  function adjustBid(direction: "up" | "down") {
    if (!data) return;
    const current = Number(bidAmount);
    const value = Number.isFinite(current) ? current : (data.tournament.current_bid ?? currentBasePrice);
    const increment = direction === "up"
      ? incrementForBid(data.tournament, value)
      : incrementForBid(data.tournament, Math.max(minimumSelectableBid, value - 0.01));
    const adjusted = direction === "up" ? value + increment : Math.max(minimumSelectableBid, value - increment);
    setBidDraft({ key: bidDraftKey, value: String(Math.round(adjusted * 100) / 100) });
  }

  function optimisticUpdate(previous: AuctionData, body: Record<string, unknown>): AuctionData {
    const tournament = previous.tournament;
    if (body.action === "select_player" && typeof body.playerId === "string") {
      const target = previous.players.find((player) => player.id === body.playerId);
      if (!target) return previous;
      const teams = previous.teams.map((team) => {
        if (team.id === target.sold_team_id) {
          return { ...team, points_remaining: team.points_remaining + (target.sold_price ?? 0) };
        }
        if (target.rtm_team_id && team.id === target.rtm_team_id) {
          return { ...team, rtm_count: (team.rtm_count ?? 0) + 1 };
        }
        return team;
      });
      return {
        ...previous,
        teams,
        players: previous.players.map((player) => player.id === target.id
          ? { ...player, status: "available", sold_team_id: null, sold_price: null, rtm_team_id: null }
          : player),
        tournament: { ...tournament, current_player_id: target.id, current_bid: null, current_bid_team_id: null },
      };
    }
    if (body.action === "rtm" && typeof body.playerId === "string" && typeof body.teamId === "string") {
      const player = previous.players.find((item) => item.id === body.playerId);
      if (!player || !player.sold_team_id) return previous;
      const currentOwner = previous.teams.find((team) => team.id === player.sold_team_id);
      const nextOwner = previous.teams.find((team) => team.id === body.teamId);
      if (!currentOwner || !nextOwner) return previous;
      const soldPrice = player.sold_price ?? 0;
      return {
        ...previous,
        teams: previous.teams.map((team) => {
          if (team.id === currentOwner.id) return { ...team, points_remaining: team.points_remaining + soldPrice };
          if (team.id === nextOwner.id) return { ...team, points_remaining: team.points_remaining - soldPrice, rtm_count: Math.max(0, (team.rtm_count ?? 0) - 1) };
          return team;
        }),
        players: previous.players.map((item) => item.id === player.id ? { ...item, sold_team_id: nextOwner.id } : item),
      };
    }
    if ((body.action === "bid" || body.action === "correct_bid") && typeof body.teamId === "string" && typeof body.amount === "number") {
      return { ...previous, tournament: { ...tournament, current_bid: body.amount, current_bid_team_id: body.teamId } };
    }
    if (body.action === "finalize" && (body.result === "sold" || body.result === "unsold")) {
      const player = previous.players.find((item) => item.id === tournament.current_player_id);
      if (!player) return previous;
      const sold = body.result === "sold";
      const teams = sold && tournament.current_bid_team_id
        ? previous.teams.map((team) => team.id === tournament.current_bid_team_id
          ? { ...team, points_remaining: team.points_remaining - (tournament.current_bid ?? 0) }
          : team)
        : previous.teams;
      return {
        ...previous,
        teams,
        players: previous.players.map((item) => item.id === player.id
          ? { ...item, status: sold ? "sold" : "unsold", sold_team_id: sold ? tournament.current_bid_team_id : null, sold_price: sold ? tournament.current_bid : null }
          : item),
        tournament: { ...tournament, current_bid: null, current_bid_team_id: null },
      };
    }
    if (body.action === "skip_player") {
      return { ...previous, tournament: { ...tournament, current_player_id: null, current_bid: null, current_bid_team_id: null } };
    }
    if (body.action === "start" || body.action === "complete") {
      const status = body.action === "start" ? "live" : "completed";
      return { ...previous, tournament: { ...tournament, status } };
    }
    return previous;
  }

  async function action(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    setMessage("");
    const before = data;
    const optimistic = before ? optimisticUpdate(before, body) : null;
    const hasOptimisticUpdate = Boolean(before && optimistic !== before);
    if (optimistic && hasOptimisticUpdate) setData(optimistic);
    try {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Auction update failed.");
      if (!hasOptimisticUpdate) await load();
      if (typeof result.warning === "string") setError(result.warning);
      else setMessage("Auction updated.");
      return true;
    } catch (reason) {
      if (hasOptimisticUpdate && before) setData(before);
      setError(reason instanceof Error ? reason.message : "Auction update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changeAuctionMode(mode: "trial" | "live") {
    if (!data || data.tournament.auction_mode === mode) return;
    setModePin("");
    setPendingMode(mode);
  }

  async function confirmAuctionModeChange() {
    if (!pendingMode) return;
    if (await action({ action: "set_mode", mode: pendingMode, adminPin: modePin })) {
      setPendingMode(null);
      setModePin("");
    }
  }

  async function confirmAuctionReset() {
    const succeeded = await action({
      action: "reset",
      ...(data?.tournament.auction_mode === "live" ? { adminPin: resetPin } : {}),
    });
    if (succeeded) {
      setSaleTestStatus(null);
      setResetDialogOpen(false);
      setResetPin("");
    }
  }

  async function submitRules(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    const form = new FormData(event.currentTarget);
    await action({
      action: "rules", pointsPerTeam: Number(form.get("pointsPerTeam")), basePrice: Number(form.get("basePrice")),
      bidIncrement: incrementRules[0]?.increment ?? data.tournament.bid_increment, bidIncrementRules: incrementRules, minSquadSize: Number(form.get("minSquadSize")),
      maxSquadSize: Number(form.get("maxSquadSize")),
    });
  }

  async function saveTournamentName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await action({ action: "tournament_name", name: tournamentName });
  }

  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await action({
      action: categoryForm.id ? "edit_category" : "add_category",
      ...(categoryForm.id ? { categoryId: categoryForm.id } : {}),
      name: categoryForm.name,
      basePrice: Number(categoryForm.basePrice),
      minPlayers: Number(categoryForm.minPlayers),
      maxPlayers: Number(categoryForm.maxPlayers),
    });
    if (saved) {
      setCategoryForm({ id: "", name: "", basePrice: "0", minPlayers: "0", maxPlayers: String(data?.tournament.max_squad_size ?? 25) });
      setMessage(categoryForm.id ? "Category updated." : "Category added.");
    }
  }

  function editCategory(category: AuctionCategory) {
    setCategoryForm({
      id: category.id,
      name: category.name,
      basePrice: String(category.base_price),
      minPlayers: String(category.min_players),
      maxPlayers: String(category.max_players),
    });
  }

  async function deleteCategory(category: AuctionCategory) {
    const deleted = await action({ action: "delete_category", categoryId: category.id });
    if (deleted) {
      if (categoryForm.id === category.id) {
        setCategoryForm({ id: "", name: "", basePrice: "0", minPlayers: "0", maxPlayers: String(data?.tournament.max_squad_size ?? 25) });
      }
      setMessage("Category deleted.");
    }
  }

  async function uploadAsset(file: File, type: "team" | "sponsor" | "player" | "background" | "tournament" | "organizer") {
    const form = new FormData();
    form.set("file", file);
    form.set("assetType", type);
    const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}/assets`, { method: "POST", body: form });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Image upload failed.");
    return String(result.url);
  }

  async function addTeam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_team", name: teamName, logoUrl: teamLogo, rtmCount: Number(teamRTM) || 0 }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to add team.");
      setTeamName(""); setTeamLogo(""); setTeamRTM("0"); await load(); setMessage("Team added.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to add team."); }
    finally { setBusy(false); }
  }

  async function saveTeam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTeam) return;
    const saved = await action({
      action: "edit_team",
      teamId: editingTeam.id,
      name: editingTeam.name,
      logoUrl: editingTeam.logo_url,
      rtmCount: Number(editingTeam.rtm_count) || 0,
    });
    if (saved) {
      setEditingTeam(null);
      setMessage("Team updated.");
    }
  }

  async function deleteTeam(team: Team) {
    setPendingDeleteTeam(team);
  }

  async function confirmDeleteTeam() {
    if (!pendingDeleteTeam) return;
    const succeeded = await action({ action: "delete_team", teamId: pendingDeleteTeam.id });
    if (succeeded) setPendingDeleteTeam(null);
  }

  async function uploadEditedTeamLogo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !editingTeam) return;
    setBusy(true);
    setError("");
    try {
      const logoUrl = await uploadAsset(file, "team");
      setEditingTeam((team) => team ? { ...team, logo_url: logoUrl } : team);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Team logo upload failed.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function addSponsor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_sponsor", name: sponsorName, sponsorTitle, logoUrl: sponsorLogo, websiteUrl: sponsorWebsite }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to add sponsor.");
      setSponsorName(""); setSponsorTitle(""); setSponsorLogo(""); setSponsorWebsite(""); await load(); setMessage("Sponsor added.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to add sponsor."); }
    finally { setBusy(false); }
  }

  async function saveSponsor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingSponsor) return;
    const saved = await action({ action: "edit_sponsor", sponsorId: editingSponsor.id, name: editingSponsor.name, sponsorTitle: editingSponsor.sponsor_title, logoUrl: editingSponsor.logo_url, websiteUrl: editingSponsor.website_url });
    if (saved) {
      setEditingSponsor(null);
      setMessage("Sponsor updated.");
    }
  }

  async function moveSponsor(index: number, direction: -1 | 1) {
    if (!data) return;
    const target = index + direction;
    if (target < 0 || target >= data.sponsors.length) return;
    const sponsorIds = data.sponsors.map((sponsor) => sponsor.id);
    [sponsorIds[index], sponsorIds[target]] = [sponsorIds[target], sponsorIds[index]];
    if (await action({ action: "reorder_sponsors", sponsorIds })) setMessage("Sponsor order updated.");
  }

  async function confirmDeleteSponsor() {
    if (!pendingDeleteSponsor) return;
    const succeeded = await action({ action: "delete_sponsor", sponsorId: pendingDeleteSponsor.id });
    if (succeeded) setPendingDeleteSponsor(null);
  }

  async function confirmDeletePlayer() {
    if (!pendingDeletePlayer) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}/players`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: pendingDeletePlayer.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete player.");
      setPendingDeletePlayer(null);
      await load();
      setMessage("Player deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete player.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadEditedSponsorLogo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !editingSponsor) return;
    setBusy(true);
    setError("");
    try {
      const logoUrl = await uploadAsset(file, "sponsor");
      setEditingSponsor((sponsor) => sponsor ? { ...sponsor, logo_url: logoUrl } : sponsor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sponsor logo upload failed.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function uploadEditedPlayerPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !editingPlayer) return;
    setBusy(true);
    setError("");
    try {
      const photoUrl = await uploadAsset(file, "player");
      updateEditingPlayer("photo_url", photoUrl);
      setMessage("New photo uploaded. Save player to apply it.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Player photo upload failed.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function importPlayers(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error("The workbook does not contain a worksheet.");
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
      if (!rows.length) throw new Error("No player rows found in the first worksheet.");
      const players = rows.map(playerImportRow);
      if (players.some((player) => !player.full_name || !player.category || !Number.isInteger(player.player_number) || player.player_number < 1 ||
          (player.age !== null && (!Number.isInteger(player.age) || player.age < 1 || player.age > 100)))) {
        throw new Error("Each row needs a Name and Category; Player Number is optional and defaults to its row number. Age must be a whole number from 1 to 100.");
      }
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}/players`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ players }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Player import failed.");
      await load();
      setMessage(`Uploaded ${result.imported} players. Existing player numbers were updated.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Player import failed.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  function downloadPlayerTemplate() {
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet([
      ["Player Number", "Name", "Category", "Role", "Age", "Batting Style", "Bowling Style", "Previous Team", "Photo URL", "WhatsappNumber", "PlayerConsent"],
    ]);
    worksheet["!cols"] = [{ wch: 16 }, { wch: 28 }, { wch: 20 }, { wch: 20 }, { wch: 10 }, { wch: 22 }, { wch: 22 }, { wch: 20 }, { wch: 50 }, { wch: 20 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(workbook, worksheet, "Players");
    XLSX.writeFile(workbook, `${slug}-auction-player-template.xlsx`);
  }

  async function openPlayerEditor(player: Player) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}/players?playerId=${encodeURIComponent(player.id)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load the player's mobile number.");
      if (result.whatsapp_number !== null && typeof result.whatsapp_number !== "string") throw new Error("Invalid mobile number response.");
      const phone = result.whatsapp_number ?? "";
      setOriginalPlayerPhone(phone);
      setEditingPlayer({ id: player.id, player_number: player.player_number, full_name: player.full_name, category: player.category, role: player.role, age: player.age, batting_style: player.batting_style, bowling_style: player.bowling_style, previous_team: player.previous_team, photo_url: player.photo_url, whatsapp_number: phone });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load the player's mobile number.");
    } finally {
      setBusy(false);
    }
  }

  async function savePlayer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPlayer) return;
    setBusy(true);
    setError("");
    try {
      const { whatsapp_number, ...player } = editingPlayer;
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}/players`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(whatsapp_number === originalPlayerPhone ? player : { ...player, whatsapp_number }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update player.");
      setEditingPlayer(null);
      await load();
      setMessage("Player details updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update player.");
    } finally {
      setBusy(false);
    }
  }

  function updateEditingPlayer<K extends keyof PlayerFormData>(key: K, value: PlayerFormData[K]) {
    setEditingPlayer((player) => player ? { ...player, [key]: value } : player);
  }

  async function selectPlayer() {
    if (!data) return;
    let playerId = "";
    const basePool = selectablePlayers.filter((player) => player.id !== currentPlayer?.id);
    const candidates = appliedSelectionCategory ? basePool.filter((player) => player.category === appliedSelectionCategory) : basePool;
    if (!candidates.length) {
      setError("No other players are available for that selection.");
      return;
    }
    if (appliedSelectionMode === "sequence") {
      const nextCandidate = [...candidates].sort((a, b) => a.player_number - b.player_number)[0];
      if (!nextCandidate) {
        setError("No player is available in sequence order.");
        return;
      }
      playerId = nextCandidate.id;
    } else {
      playerId = candidates[Math.floor(Math.random() * candidates.length)].id;
    }
    if (playerId === currentPlayer?.id) {
      setError("That player is already on the auction block.");
      return;
    }
    await action({ action: "select_player", playerId });
  }

  function applyQueueSettings() {
    setAppliedSelectionMode(selectionMode);
    setAppliedSelectionCategory(selectionCategory);
    setError("");
    setMessage("Player queue settings applied.");
  }

  async function reauctionUnsoldPlayers(category?: string) {
    const succeeded = await action(category !== undefined ? { action: "reauction_unsold", category } : { action: "reauction_unsold" });
    if (succeeded) {
      setMessage(category ? `Unsold players in ${category} are available again.` : "All unsold players are available again.");
    }
  }

  async function selectPlayerFromTable(player: Player) {
    if (player.id === currentPlayer?.id) return;
    if (player.is_on_hold) {
      setError("Release this player from hold before calling them.");
      return;
    }
    if (player.status === "sold") {
      setPendingReauctionPlayer(player);
      return;
    }

    await action({ action: "select_player", playerId: player.id });
  }

  async function setPlayerHold(player: Player) {
    const onHold = !player.is_on_hold;
    if (await action({ action: "set_player_hold", playerId: player.id, onHold })) {
      setMessage(onHold ? `${player.full_name} is on hold.` : `${player.full_name} has been released from hold.`);
    }
  }

  async function confirmReauction() {
    if (!pendingReauctionPlayer) return;
    const selected = pendingReauctionPlayer;
    const succeeded = await action({ action: "select_player", playerId: selected.id });
    if (succeeded) setPendingReauctionPlayer(null);
  }

  async function applyTeamRTM(team: Team) {
    if (!data || !pendingRTMPlayer || pendingRTMPlayer.status !== "sold" || !pendingRTMPlayer.sold_team_id) return;
    const soldPlayer = pendingRTMPlayer;
    const category = data.categories.find((item) => item.id === soldPlayer.category_id);
    const reserve = reserveForTeam(team, soldPlayer.category_id);
    const rtmBoost = (team.rtm_count ?? 0) * (category?.base_price ?? data.tournament.base_price);
    const maxBid = Math.max(0, Number(team.points_remaining) - reserve + rtmBoost);
    if ((team.rtm_count ?? 0) <= 0 || team.id === soldPlayer.sold_team_id ||
        categoryLimitReached(team, soldPlayer.category_id) || Number(soldPlayer.sold_price ?? 0) > maxBid) {
      setError(`${team.name} is not eligible for RTM.`);
      return;
    }
    const succeeded = await action({ action: "rtm", playerId: soldPlayer.id, teamId: team.id });
    if (succeeded) {
      setPendingRTMPlayer(null);
      setMessage(`${team.name} applied RTM for ${soldPlayer.full_name}.`);
    }
  }

  async function placeTeamBid(team: Team) {
    const amount = Number(bidAmount);
    if (!Number.isFinite(amount) || amount < minimumSelectableBid) {
      setError(`Enter a bid of at least ${minimumSelectableBid}.`);
      return;
    }
    if (amount > maximumBidForTeam(team)) {
      setError(`${team.name} can bid up to ${maximumBidForTeam(team)}; ${reserveForTeam(team)} points are reserved for the remaining minimum squad slots.`);
      return;
    }
    if (categoryLimitReached(team)) {
      setError(`${team.name} has reached the maximum player count for ${currentCategory?.name ?? "this category"}.`);
      return;
    }
    const body = { action: data?.tournament.current_bid != null && amount <= data.tournament.current_bid ? "correct_bid" : "bid", teamId: team.id, amount };
    setError("");
    setMessage("");
    setData((previous) => previous ? optimisticUpdate(previous, body) : previous);
    pendingBidCount.current += 1;
    setPendingBids(pendingBidCount.current);
    const request = bidQueue.current.then(async () => {
      const response = await fetch(`/api/admin/auctions/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Bid update failed.");
    });
    bidQueue.current = request.catch((reason: unknown) => {
      failedBidQueue.current = true;
      setError(reason instanceof Error ? reason.message : "Bid update failed.");
    }).then(async () => {
      pendingBidCount.current -= 1;
      setPendingBids(pendingBidCount.current);
      if (pendingBidCount.current === 0 && failedBidQueue.current) {
        failedBidQueue.current = false;
        try {
          await load();
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Unable to refresh auction after bid error.");
        }
      }
    });
  }

  async function uploadLogo(event: React.ChangeEvent<HTMLInputElement>, type: "team" | "sponsor" | "background" | "tournament" | "organizer") {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError("");
    try {
      const url = await uploadAsset(file, type);
      if (type === "team") setTeamLogo(url);
      else if (type === "sponsor") setSponsorLogo(url);
      else if (type === "background") setBackgroundUrl(url);
      else if (type === "tournament") setTournamentLogoUrl(url);
      else setOrganizerLogoUrls((current) => [...current.split(/\r?\n/).map((item) => item.trim()).filter(Boolean), url].join("\n"));
      setMessage(type === "background" ? "Background uploaded; save it to apply to public and projector pages." : "Image uploaded; save presentation settings to apply it.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Logo upload failed.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  if (!data) return <main className="min-h-screen bg-slate-50 p-8">{error || "Loading auction…"}</main>;

  const publicUrl = `${publicOrigin}/auction/${encodeURIComponent(data.tournament.slug)}`;
  const shareUrl = `https://${AUCTION_DOMAIN}/auction/${encodeURIComponent(data.tournament.slug)}`;

  async function copyShareUrl(label: string, suffix = "") {
    const url = `${shareUrl}${suffix}`;
    setError(""); setMessage("");
    try {
      await navigator.clipboard.writeText(url);
      setMessage(`${label} URL copied: ${url}`);
    } catch {
      setError(`Could not copy the ${label.toLowerCase()} URL. Copy it manually: ${url}`);
    }
  }

  const saleTestPanel = <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
    <span aria-hidden="true" className={`h-3 w-3 rounded-full ${whatsappEnabled ? "bg-emerald-500" : "bg-red-500"}`} />
    <p className="text-sm font-bold text-slate-900">WhatsApp Notification Feature <span className={whatsappEnabled ? "text-emerald-700" : "text-red-700"}>{whatsappEnabled ? "Enabled" : "Disabled"}</span></p>
    {saleTestError && <p role="alert" className="text-sm font-semibold text-red-700">{saleTestError}</p>}
    {saleTestStatus?.configurationError && <p role="alert" className="text-sm font-semibold text-red-700">{saleTestStatus.configurationError}</p>}
  </div>;

  return (
    <main className={`min-h-screen px-4 py-7 sm:px-8 sm:py-8 ${view === "setup" ? "bg-[#f3f5f8]" : "bg-[#f4f6fa]"}`}>
      <div className="mx-auto max-w-7xl">
        <header className={`relative isolate overflow-hidden rounded-3xl px-5 py-6 text-white shadow-xl shadow-slate-900/10 sm:px-8 sm:py-8 ${view === "setup" ? "bg-gradient-to-br from-[#07172a] via-[#102b42] to-[#0d4150]" : "bg-[#091629]"}`}>
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-orange-500/15 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-1/3 h-72 w-72 rounded-full bg-blue-500/10 blur-3xl" />
          {view === "setup" && <div aria-hidden="true" className="pointer-events-none absolute -right-12 bottom-[-8rem] h-64 w-64 rounded-full border border-white/10 sm:h-80 sm:w-80"><div className="absolute inset-8 rounded-full border border-white/10" /><div className="absolute inset-16 rounded-full border border-white/10" /></div>}
          <div className="relative">
            <Link href="/admin/auctions" className="inline-flex items-center gap-2 text-sm font-bold text-slate-300 transition hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-300">← Auction list</Link>
            <div className="mt-7 flex flex-wrap items-end justify-between gap-5">
              <div className="flex min-w-0 items-center gap-4">
                {data.tournament.tournament_logo_url && <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white p-2"><AuctionImage src={data.tournament.tournament_logo_url} alt="" width={80} height={80} className="h-full w-full object-contain" /></span>}
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-300">{view === "setup" ? "Tournament workspace" : "Auction control room"}</p>
                  <h1 className="mt-2 break-words text-3xl font-black tracking-tight sm:text-4xl">{data.tournament.name}</h1>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">{view === "setup" ? "Your home for tournament settings, players, teams and everything auction day needs." : "Host your auction and manage live bidding."}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {view === "setup" && (data.tournament.auction_mode === "trial" || data.tournament.auction_mode === "live") && <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200">{data.tournament.auction_mode === "trial" ? "Trial mode" : "Live mode"}</span>}
                <span className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-black uppercase tracking-wide ${data.tournament.status === "live" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-white/15 bg-white/10 text-slate-200"}`}><span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />{data.tournament.status}</span>
              </div>
            </div>
          </div>
        </header>
        <nav aria-label="Auction pages and sharing" className={`mt-5 flex flex-wrap gap-2 ${view === "setup" ? "rounded-2xl border border-slate-200/80 bg-white p-2 shadow-sm" : ""}`}>
          <Link href={`/admin/auctions/${slug}`} aria-current={view === "setup" ? "page" : undefined} className={`rounded-lg border px-4 py-2 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${view === "setup" ? "border-orange-300 bg-orange-50 text-orange-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>Auction Setup</Link>
          <Link href={`/admin/auctions/${slug}/run`} aria-current={view === "run" ? "page" : undefined} className={`rounded-lg border px-4 py-2 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 ${view === "run" ? "border-orange-300 bg-orange-50 text-orange-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>Auction Console</Link>
          <div className="inline-flex">
            <Link href={publicUrl} target="_blank" className="rounded-l-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700">Viewer ↗</Link>
            <button type="button" onClick={() => copyShareUrl("Viewer")} aria-label="Copy viewer URL" title="Copy viewer URL" className="rounded-r-lg border border-l-0 border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"><ClipboardIcon /></button>
          </div>
          <div className="inline-flex">
            <Link href={`${publicUrl}/projector`} target="_blank" className="rounded-l-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700">Projector ↗</Link>
            <button type="button" onClick={() => copyShareUrl("Projector", "/projector")} aria-label="Copy projector URL" title="Copy projector URL" className="rounded-r-lg border border-l-0 border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"><ClipboardIcon /></button>
          </div>
          <div className="inline-flex">
            <Link href={`${publicUrl}/overlay`} target="_blank" className="rounded-l-lg border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-bold text-orange-800">YouTube Overlay ↗</Link>
            <button type="button" onClick={() => copyShareUrl("Overlay", "/overlay")} aria-label="Copy overlay URL" title="Copy overlay URL" className="rounded-r-lg border border-l-0 border-orange-300 bg-orange-50 px-3 py-2 text-orange-800 hover:bg-orange-100"><ClipboardIcon /></button>
          </div>
        </nav>
        {(error || message) && <div role={error ? "alert" : "status"} className={`fixed right-4 top-4 z-[100] flex max-w-[min(26rem,calc(100vw-2rem))] items-start gap-3 rounded-xl border px-4 py-3 text-sm font-semibold shadow-2xl ${error ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-800"}`}>
          <p className="min-w-0 flex-1 break-words">{error || message}</p>
          <button type="button" aria-label="Dismiss notification" onClick={() => { setError(""); setMessage(""); }} className="-mr-1 grid h-6 w-6 shrink-0 place-items-center rounded-full text-base leading-none hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">×</button>
        </div>}

        {view === "run" && saleTestPanel}

        {view === "setup" && <>
        <div className="mt-8 flex items-end justify-between gap-3">
          <div><p className="text-xs font-black uppercase tracking-[0.16em] text-orange-700">Auction setup</p><h2 className="mt-1 text-xl font-black tracking-tight text-slate-950">Your workspace</h2></div>
          <span className="hidden text-xs font-semibold text-slate-500 sm:block">Choose a section to manage</span>
        </div>
        <nav aria-label="Tournament setup sections" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {setupTabs.map(({ id, label, description }) => <button key={id} type="button" onClick={() => setSetupTab(id)} aria-current={setupTab === id ? "page" : undefined} className={`flex min-h-20 items-start gap-3 rounded-2xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 sm:p-4 ${setupTab === id ? "border-slate-900 bg-slate-900 text-white shadow-lg shadow-slate-900/15" : "border-slate-200/80 bg-white text-slate-800 shadow-sm hover:border-orange-200 hover:bg-orange-50/40"}`}>
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${setupTab === id ? "bg-orange-400/20 text-orange-300" : "bg-slate-100 text-slate-600"}`}><SetupTabIcon tab={id} /></span>
            <span className="min-w-0"><span className="block text-sm font-extrabold leading-tight">{label}</span><span className={`mt-1 block text-xs leading-4 ${setupTab === id ? "text-slate-300" : "text-slate-500"}`}>{description}</span></span>
          </button>)}
        </nav>

        {setupTab === "overview" && <>
        <div className="mt-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-orange-700">Tournament dashboard</p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950">Auction overview</h2>
            <p className="mt-1 text-sm text-slate-500">A quick snapshot of your tournament and its settings.</p>
          </div>
          <Link href={`/admin/auctions/${slug}/run`} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700">Open auction console →</Link>
        </div>
        <section aria-label="Tournament snapshot" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Teams", data.teams.length, "Registered", "bg-orange-400"], ["Players", data.players.length, "In the player pool", "bg-blue-400"], ["Sold", soldPlayers, "Assigned to teams", "bg-emerald-400"], ["Unsold", unsoldPlayers, "Awaiting re-auction", "bg-rose-400"]].map(([label, value, detail, accent]) => (
            <div key={label} className="relative overflow-hidden rounded-[22px] border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_-20px_rgba(15,23,42,0.2)] sm:p-5"><span aria-hidden="true" className={`absolute left-0 top-5 h-8 w-1 rounded-r-full ${accent}`} /><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p><p className="mt-3 text-3xl font-black tabular-nums tracking-tight text-slate-950">{value}</p><p className="mt-1 text-xs font-medium text-slate-500">{detail}</p></div>
          ))}
        </section>
        <div className="mt-8">
          <h2 className="text-lg font-black text-slate-950">Manage settings</h2>
          <p className="mt-1 text-sm text-slate-500">Open a section to review or update its settings.</p>
        </div>
        <div className="mt-4 grid gap-3">
        <OverviewSection title="Tournament settings" description="Name, auction date and RTM visibility">
        <OverviewSetting title="Tournament name" description="Change the name shown on the viewer and projector. The public URL stays the same." icon="overview">
          <form onSubmit={saveTournamentName} className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-[1_1_12rem] text-xs font-bold text-slate-600">Name<input value={tournamentName} onChange={(event) => setTournamentName(event.target.value)} className={overviewInputClass} maxLength={120} required disabled={busy} /></label>
            <button type="submit" className={overviewButtonClass} disabled={busy}>Save name</button>
          </form>
        </OverviewSetting>
        <OverviewSetting title="Auction date" description="Set the date viewers will see before the auction begins." icon="overview">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-[1_1_12rem] text-xs font-bold text-slate-600">Scheduled date<input type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} className={overviewInputClass} /></label>
            <button type="button" className={overviewButtonClass} disabled={busy} onClick={() => void action({ action: "schedule", scheduledDate: scheduledDate || null })}>Save date</button>
            <Link href={`/admin/auctions/${slug}/run`} className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Open auction console →</Link>
          </div>
        </OverviewSetting>
        <OverviewSetting title="RTM enabled league" description="Controls RTM visibility on viewer pages and the RTM action in the auction console. It does not change auction rules or team RTM counts." icon="rules">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-[1_1_10rem] text-xs font-bold text-slate-600">RTM enabled
              <select value={rtmEnabled ? "yes" : "no"} onChange={(event) => setRtmEnabled(event.target.value === "yes")} className={overviewInputClass} disabled={busy}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
            <button type="button" className={overviewButtonClass} disabled={busy} onClick={() => void action({ action: "rtm_visibility", enabled: rtmEnabled })}>Save RTM setting</button>
          </div>
        </OverviewSetting>
        </OverviewSection>
        <OverviewSection title="Auction Look &amp; Feel" description="Viewer squad, projector theme, colors and player details">
        <OverviewSetting title="Viewer squad view" description="Choose how team squads appear to viewers. Field positions are illustrative." icon="teams">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-[1_1_10rem] text-xs font-bold text-slate-600">Squad view
              <select value={viewerSquadView} onChange={(event) => setViewerSquadView(event.target.value === "field" ? "field" : "cards")} className={overviewInputClass} disabled={busy}>
                <option value="cards">Cards</option>
                <option value="field">Field view</option>
              </select>
            </label>
            <button type="button" className={overviewButtonClass} disabled={busy} onClick={() => void action({ action: "viewer_squad_view", view: viewerSquadView })}>Save squad view</button>
          </div>
        </OverviewSetting>
        <OverviewSetting title="Projector theme" description="Choose the live projector layout. Both themes keep tournament branding and the team summary." icon="branding">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-[1_1_10rem] text-xs font-bold text-slate-600">Theme
              <select value={projectorTheme} onChange={(event) => setProjectorTheme(event.target.value === "spotlight" ? "spotlight" : "classic")} className={overviewInputClass} disabled={busy}>
                <option value="classic">Theme 1 - Classic</option>
                <option value="spotlight">Theme 2 - Spotlight</option>
              </select>
            </label>
            <button type="button" className={overviewButtonClass} disabled={busy} onClick={() => void action({ action: "projector_theme", theme: projectorTheme })}>Save projector theme</button>
          </div>
        </OverviewSetting>
        <OverviewSetting title="Auction color palette" description="Choose the colors used across this tournament’s public viewer and projector. Bid and player-status colors stay distinct." icon="branding">
          <fieldset className="flex flex-wrap gap-2" disabled={busy}>
            <legend className="sr-only">Auction color palette</legend>
            {AUCTION_COLOR_THEME_OPTIONS.map((theme) => <label key={theme.value} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${colorTheme === theme.value ? "border-orange-400 bg-orange-50 text-slate-950 ring-2 ring-orange-500/15" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>
              <input type="radio" name="auction-color-theme" value={theme.value} checked={colorTheme === theme.value} onChange={() => setColorTheme(theme.value)} className="peer sr-only" />
              <span aria-hidden="true" className="h-5 w-5 rounded-full ring-1 ring-black/10 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-slate-900" style={{ backgroundColor: theme.swatch }} />
              {theme.label}
            </label>)}
          </fieldset>
          <button type="button" className={`${overviewButtonClass} mt-4`} disabled={busy} onClick={() => void action({ action: "color_theme", theme: colorTheme })}>Save color palette</button>
        </OverviewSetting>
        <OverviewSetting title="Player Detail Fields" description="Choose which details appear on the projector and viewer pages. The player name always remains visible." icon="players">
          <fieldset className="flex flex-wrap gap-2" disabled={busy}>
            <legend className="sr-only">Projector player detail fields</legend>
            <label className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">
              <input type="checkbox" checked={showPlayerCategory} onChange={(event) => setShowPlayerCategory(event.target.checked)} className="h-4 w-4 accent-orange-600" />
              Category
            </label>
            {PROJECTOR_PLAYER_FIELDS.map((field) => <label key={field.id} className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">
              <input type="checkbox" checked={projectorFields.includes(field.id)} onChange={(event) => setProjectorFields((current) => event.target.checked ? [...current, field.id] : current.filter((id) => id !== field.id))} className="h-4 w-4 accent-orange-600" />
              {field.label}
            </label>)}
          </fieldset>
          <button type="button" className={`${overviewButtonClass} mt-4`} disabled={busy} onClick={() => void action({ action: "projector_player_fields", fields: projectorFields, showCategory: showPlayerCategory })}>Save player detail fields</button>
        </OverviewSetting>
        </OverviewSection>
        <OverviewSection title="WhatsApp notifications" description="Sender settings and sale-message status">
        <OverviewSetting title="WhatsApp notifications" description="Send the approved auction template to sold players using tournament, player, team, value and auction-link details. Disabling this stops new sends for this tournament. The access token stays in the server environment." icon="message">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-[1_1_10rem] text-xs font-bold text-slate-600">WhatsApp Notification Enable?
              <select value={whatsappNotificationsEnabled ? "yes" : "no"} onChange={(event) => setWhatsappNotificationsEnabled(event.target.value === "yes")} className={overviewInputClass} disabled={busy}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
            <label className="min-w-0 flex-[1_1_12rem] text-xs font-bold text-slate-600">Phone Number ID
              <select value={whatsappPhoneNumberId} onChange={(event) => setWhatsappPhoneNumberId(event.target.value)} className={overviewInputClass} disabled={busy}>
                <option value="">Choose a sender</option>
                <option value={whatsappPhoneNumberIds.live}>Live ({whatsappPhoneNumberIds.live})</option>
                <option value={whatsappPhoneNumberIds.test}>Test ({whatsappPhoneNumberIds.test})</option>
                {data.tournament.whatsapp_phone_number_id &&
                  data.tournament.whatsapp_phone_number_id !== whatsappPhoneNumberIds.live &&
                  data.tournament.whatsapp_phone_number_id !== whatsappPhoneNumberIds.test &&
                  <option value={data.tournament.whatsapp_phone_number_id}>Current saved ID ({data.tournament.whatsapp_phone_number_id})</option>}
              </select>
            </label>
            <label className="min-w-0 flex-[1_1_14rem] text-xs font-bold text-slate-600">Template name
              <input value={whatsappTemplateName} onChange={(event) => setWhatsappTemplateName(event.target.value)} placeholder="e.g. hello_world" pattern="[a-z0-9_]{1,512}" className={overviewInputClass} disabled={busy} />
            </label>
            <label className="min-w-0 flex-[1_1_12rem] text-xs font-bold text-slate-600">Template language
              <select value={whatsappTemplateLanguage} onChange={(event) => {
                if (isWhatsAppTemplateLanguage(event.target.value)) setWhatsappTemplateLanguage(event.target.value);
                else setError("Choose a valid WhatsApp template language.");
              }} className={overviewInputClass} disabled={busy}>
                {whatsappTemplateLanguage === "" && <option value="" disabled>Language unavailable</option>}
                <option value="en">English</option>
                <option value="en_US">English (US)</option>
              </select>
            </label>
            <button type="button" className={overviewButtonClass} disabled={busy || whatsappTemplateLanguage === ""} onClick={() => { setSaleTestStatus(null); void action({ action: "whatsapp_notifications", enabled: whatsappNotificationsEnabled, phoneNumberId: whatsappPhoneNumberId, templateName: whatsappTemplateName, templateLanguage: whatsappTemplateLanguage }); }}>Save WhatsApp setting</button>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Use the Phone Number ID (not the phone number) and select the language approved for your template. The template uses named variables: tournament_name, player_name, team_name, auction_value and auction_link. The opening text header uses tournament_name. A real sender may incur messaging charges.</p>
        </OverviewSetting>
        {saleTestPanel}
        </OverviewSection>
        </div>
        </>}

        <div className={`mt-7 grid gap-6 ${setupTab === "branding" || setupTab === "rules" ? "lg:grid-cols-2" : "lg:grid-cols-1"} ${setupTab === "overview" ? "hidden" : ""}`}>
          {setupTab === "branding" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Public page background</h2>
            <p className="mt-1 text-sm text-slate-600">Choose the background shown on the owner/viewer page and projector. For projection, use a landscape, high-resolution image.</p>
            <label className="mt-4 block text-xs font-bold text-slate-600">Background image URL<input value={backgroundUrl} onChange={(event) => setBackgroundUrl(event.target.value)} className={inputClass} placeholder="https://…" /></label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload background<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void uploadLogo(event, "background")} /></label>
              <button className={buttonClass} disabled={busy} onClick={() => void action({ action: "background", backgroundUrl: backgroundUrl.trim() || null })}>Save background</button>
              {backgroundUrl && <button className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700" disabled={busy} onClick={() => { setBackgroundUrl(""); void action({ action: "background", backgroundUrl: null }); }}>Remove background</button>}
            </div>
            {backgroundUrl && <AuctionImage src={backgroundUrl} alt="Selected auction background preview" width={640} height={200} className="mt-4 h-36 w-full rounded-lg border border-slate-200 object-cover" />}
          </section>}
          {setupTab === "branding" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Projector branding</h2>
            <p className="mt-1 text-sm text-slate-600">The projector rotates organizer logos on the left and sponsor logos on the right, with the tournament logo in the center.</p>
            <label className="mt-4 block text-xs font-bold text-slate-600">Tournament logo URL<input value={tournamentLogoUrl} onChange={(event) => setTournamentLogoUrl(event.target.value)} className={inputClass} placeholder="https://…" /></label>
            <label className="mt-3 block text-xs font-bold text-slate-600">Organizer logo URLs <span className="font-normal text-slate-500">(one per line)</span><textarea rows={3} value={organizerLogoUrls} onChange={(event) => setOrganizerLogoUrls(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-orange-500" placeholder="https://logo-one.png&#10;https://logo-two.png" /></label>
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload tournament logo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void uploadLogo(event, "tournament")} /></label>
              <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Add organizer logo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void uploadLogo(event, "organizer")} /></label>
              <button className={buttonClass} disabled={busy} onClick={() => void action({ action: "presentation", tournamentLogoUrl: tournamentLogoUrl.trim() || null, organizerLogoUrls: organizerLogoUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean) })}>Save projector logos</button>
            </div>
          </section>}
          {setupTab === "rules" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Player categories</h2>
            <p className="mt-1 text-sm text-slate-600">Set each category’s opening price and per-team minimum/maximum. You can update these rules while the auction is running; minimums count toward the tournament minimum squad size.</p>
            <form onSubmit={saveCategory} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">Name<input value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} className={inputClass} maxLength={80} required disabled={busy} /></label>
              <label className="text-xs font-bold text-slate-600">Base price<input value={categoryForm.basePrice} onChange={(event) => setCategoryForm({ ...categoryForm, basePrice: event.target.value })} className={inputClass} type="number" min="0" step="0.01" required disabled={busy} /></label>
              <label className="text-xs font-bold text-slate-600">Min players per team<input value={categoryForm.minPlayers} onChange={(event) => setCategoryForm({ ...categoryForm, minPlayers: event.target.value })} className={inputClass} type="number" min="0" step="1" required disabled={busy} /></label>
              <label className="text-xs font-bold text-slate-600">Max players per team<input value={categoryForm.maxPlayers} onChange={(event) => setCategoryForm({ ...categoryForm, maxPlayers: event.target.value })} className={inputClass} type="number" min="1" step="1" required disabled={busy} /></label>
              <div className="flex gap-2 sm:col-span-2">
                <button disabled={busy} className={buttonClass}>{categoryForm.id ? "Save category" : "Add category"}</button>
                {categoryForm.id && <button type="button" disabled={busy} onClick={() => setCategoryForm({ id: "", name: "", basePrice: "0", minPlayers: "0", maxPlayers: String(data.tournament.max_squad_size) })} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold">Cancel edit</button>}
              </div>
            </form>
            <div className="mt-4 grid gap-2">
              {data.categories.map((category) => {
                const playerCount = data.players.filter((player) => player.category_id === category.id).length;
                return <div key={category.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                  <div><p className="font-bold text-slate-900">{category.name}</p><p className="text-xs text-slate-600">Base {category.base_price} · Min {category.min_players} · Max {category.max_players} · {playerCount} players</p></div>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => editCategory(category)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">Edit</button>
                    <button type="button" disabled={busy || playerCount > 0} title={playerCount ? "Remove all players in this category first" : undefined} onClick={() => void deleteCategory(category)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Delete</button>
                  </div>
                </div>;
              })}
              {data.categories.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-600">Add categories before importing players.</p>}
            </div>
          </section>}

          {setupTab === "rules" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Auction rules</h2>
            <form onSubmit={submitRules} className="mt-4 grid grid-cols-2 gap-3">
              {[
                ["pointsPerTeam", "Points per team", data.tournament.points_per_team, 0],
                ["basePrice", "Player base price", data.tournament.base_price, 0],
                ["minSquadSize", "Minimum squad size", data.tournament.min_squad_size, 0],
                ["maxSquadSize", "Maximum squad size", data.tournament.max_squad_size, 1],
              ].map(([key, label, value, min]) => <label key={key} className="text-xs font-bold text-slate-600">{label}<input className={inputClass} type="number" name={String(key)} min={Number(min)} step={key === "minSquadSize" || key === "maxSquadSize" ? 1 : 0.01} defaultValue={Number(value)} required disabled={busy} /></label>)}
              <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-extrabold text-slate-900">Bid increment rules</p><p className="text-xs text-slate-500">The increment is selected from the current highest bid.</p></div><button type="button" disabled={busy} onClick={() => setIncrementRules((rules) => [...rules, { from: (rules.at(-1)?.from ?? 0) + 1, increment: rules.at(-1)?.increment ?? data.tournament.bid_increment }])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">Add range</button></div><div className="mt-3 grid gap-2">{incrementRules.map((rule, index) => <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"><label className="text-xs font-bold text-slate-600">From bid<input className={inputClass} type="number" min={0} step="0.01" value={rule.from} disabled={busy || index === 0} onChange={(event) => setIncrementRules((rules) => rules.map((item, itemIndex) => itemIndex === index ? { ...item, from: Number(event.target.value) } : item))} /></label><label className="text-xs font-bold text-slate-600">Increment<input className={inputClass} type="number" min="0.01" step="0.01" value={rule.increment} disabled={busy} onChange={(event) => setIncrementRules((rules) => rules.map((item, itemIndex) => itemIndex === index ? { ...item, increment: Number(event.target.value) } : item))} /></label><button type="button" disabled={busy || index === 0} onClick={() => setIncrementRules((rules) => rules.filter((_, itemIndex) => itemIndex !== index))} className="h-10 rounded-lg border border-red-200 bg-white px-3 text-xs font-bold text-red-700 disabled:opacity-50">Remove</button></div>)}</div></div>
              <div className="col-span-2"><button disabled={busy} className={buttonClass}>Save rules</button><p className="mt-2 text-xs text-slate-500">Rules stay editable. Changing team points adjusts each remaining budget by the same difference.</p></div>
            </form>
          </section>}

          {setupTab === "teams" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Teams</h2>
            <form onSubmit={addTeam} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">Team name<input value={teamName} onChange={(event) => setTeamName(event.target.value)} className={inputClass} maxLength={120} required /></label>
              <label className="text-xs font-bold text-slate-600">Logo image URL or upload<input value={teamLogo} onChange={(event) => setTeamLogo(event.target.value)} className={inputClass} placeholder="https://…" /></label>
              <label className="text-xs font-bold text-slate-600">RTM count<input type="number" min="0" step="1" value={teamRTM} onChange={(event) => setTeamRTM(event.target.value)} className={inputClass} /></label>
              <div className="flex items-center gap-3 sm:col-span-2">
                <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void uploadLogo(event, "team")} /></label>
                <button disabled={busy || data.tournament.status !== "setup"} className={buttonClass}>Add team</button>
              </div>
            </form>
            <div className="mt-4 grid gap-2">{data.teams.map((team) => <div key={team.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex min-w-0 items-center gap-3"><TeamMark name={team.name} logoUrl={team.logo_url} size="sm" /><div><p className="font-bold text-slate-900">{team.name}</p><p className="text-xs text-slate-500">{team.points_remaining} remaining</p></div></div><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => setEditingTeam({ id: team.id, name: team.name, logo_url: team.logo_url, rtm_count: team.rtm_count ?? 0 })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">Edit team</button><button type="button" disabled={busy || data.tournament.status !== "setup"} onClick={() => void deleteTeam(team)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Delete</button></div></div>)}</div>
            {data.tournament.status !== "setup" && <p className="mt-3 text-xs text-slate-500">Team names and logos remain editable after the auction begins. Adding or deleting teams is available before it starts.</p>}
          </section>}

          {setupTab === "players" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Player pool</h2>
            <p className="mt-1 text-sm text-slate-600">Download the template, fill in one player per row, then upload the completed workbook. Name and Category are required; Player Number is optional and defaults to the row number.</p>
            <p className="mt-2 text-sm text-slate-600">Enter WhatsappNumber as text with + and country code. Use Yes or No for PlayerConsent only when it reflects the player&apos;s actual permission for Beyond Auctions sale notifications. A blank contact cell clears that saved value on re-import; a missing column leaves it unchanged.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={downloadPlayerTemplate}>Download Excel template</button>
              <label className={`inline-flex cursor-pointer items-center ${buttonClass} ${busy || data.tournament.status !== "setup" ? "cursor-not-allowed opacity-50" : ""}`}>{busy ? "Working…" : "Upload player list (Excel)"}<input type="file" accept=".xlsx,.xls" disabled={busy || data.tournament.status !== "setup"} className="sr-only" onChange={(event) => void importPlayers(event)} /></label>
            </div>
            <p className="mt-3 text-xs text-slate-500">{data.tournament.status === "setup" ? "Player imports are available before the auction starts; matching player numbers are updated." : "Player imports are locked after the auction starts."} Player records are shown publicly without contact or identity details.</p>
            {error && <p className="mt-2 text-sm font-semibold text-red-700">Upload error: {error}</p>}
            <p className="mt-2 text-sm font-semibold text-slate-700">{availablePlayers.length} available · {soldPlayers} sold · {unsoldPlayers} unsold</p>
          </section>}

          {setupTab === "sponsors" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">Sponsors</h2>
            <p className="mt-1 text-sm text-slate-600">Use the arrows to change the order shown on the viewer and projector.</p>
            <form onSubmit={addSponsor} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">Sponsor name<input value={sponsorName} onChange={(event) => setSponsorName(event.target.value)} className={inputClass} maxLength={120} required /></label>
              <label className="text-xs font-bold text-slate-600">Sponsor title (optional)<input value={sponsorTitle} onChange={(event) => setSponsorTitle(event.target.value)} className={inputClass} maxLength={120} placeholder="Title Partner, Beverage Partner…" /></label>
              <label className="text-xs font-bold text-slate-600">Logo image URL or upload<input value={sponsorLogo} onChange={(event) => setSponsorLogo(event.target.value)} className={inputClass} placeholder="https://…" /></label>
              <label className="text-xs font-bold text-slate-600">Website URL<input value={sponsorWebsite} onChange={(event) => setSponsorWebsite(event.target.value)} className={inputClass} placeholder="https://…" /></label>
              <div className="flex items-end gap-3">
                <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void uploadLogo(event, "sponsor")} /></label>
                <button disabled={busy} className={buttonClass}>Add sponsor</button>
              </div>
            </form>
            <div className="mt-4 grid gap-2">{data.sponsors.map((sponsor, index) => <div key={sponsor.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"><div className="flex min-w-0 items-center gap-2">{sponsor.logo_url && <AuctionImage src={sponsor.logo_url} alt="" width={32} height={32} className="h-8 w-8 object-contain" />}<span>{sponsor.sponsor_title ? `${sponsor.sponsor_title} · ` : ""}{sponsor.name}</span></div><div className="flex gap-2"><button type="button" aria-label={`Move ${sponsor.name} up`} disabled={busy || index === 0} onClick={() => void moveSponsor(index, -1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">↑</button><button type="button" aria-label={`Move ${sponsor.name} down`} disabled={busy || index === data.sponsors.length - 1} onClick={() => void moveSponsor(index, 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">↓</button><button type="button" disabled={busy} onClick={() => setEditingSponsor({ ...sponsor })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50">Edit</button><button type="button" disabled={busy} onClick={() => setPendingDeleteSponsor(sponsor)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Delete</button></div></div>)}</div>
          </section>}
        </div>
        {setupTab === "players" && <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5"><h2 className="font-black text-slate-900">Players · individual editing</h2><p className="mt-1 text-sm text-slate-600">Edit player details without re-importing the spreadsheet.</p></div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="sticky top-0 bg-slate-100 text-xs uppercase text-slate-600"><tr><th className="p-3">#</th><th className="p-3">Player</th><th className="p-3">Category</th><th className="p-3">Status</th>{whatsappEnabled && <th className="p-3">WhatsApp</th>}<th className="p-3">Actions</th></tr></thead>
              <tbody>{data.players.map((player) => <tr key={player.id} className="border-t border-slate-100"><td className="p-3 font-bold">{player.player_number}</td><td className="p-3 font-semibold"><PlayerName key={player.photo_url} player={player} /></td><td className="p-3">{player.category}</td><td className="p-3 capitalize">{player.status}</td>{whatsappEnabled && <td className="p-3"><WhatsappStatusBadge status={whatsappByPlayer.get(player.id)} /></td>}<td className="p-3"><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void openPlayerEditor(player)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 disabled:opacity-50">Edit player</button>{data.tournament.status === "setup" && <button type="button" disabled={busy} onClick={() => setPendingDeletePlayer(player)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">Delete</button>}</div></td></tr>)}</tbody>
            </table>
          </div>
        </section>}
        </>}

        {view === "run" && <section className="relative isolate mt-7 overflow-hidden rounded-[28px] border border-slate-800 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 p-4 text-white shadow-2xl sm:p-7">
          {data.tournament.auction_mode === "trial" && <div aria-hidden="true" data-testid="trial-watermark" className="pointer-events-none absolute inset-0 -z-10 grid select-none place-items-center overflow-hidden">
            <span className="-rotate-12 text-[clamp(6rem,22vw,18rem)] font-black uppercase leading-none tracking-widest text-white/[0.06]">Trial</span>
          </div>}
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-orange-300">Auction control room</p>
              <h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Run the auction</h2>
              <p className="mt-2 text-sm text-slate-300">Host controls · public pages update live</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="flex rounded-xl border border-white/15 bg-white/5 p-1" aria-label="Auction mode">
                <button type="button" disabled={busy || data.tournament.auction_mode === "trial"} onClick={() => void changeAuctionMode("trial")} className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${data.tournament.auction_mode === "trial" ? "bg-orange-500 text-white shadow" : "text-slate-200 hover:bg-white/10"}`}>Trial Mode</button>
                <button type="button" disabled={busy || data.tournament.auction_mode === "live"} onClick={() => void changeAuctionMode("live")} className={`rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${data.tournament.auction_mode === "live" ? "bg-emerald-500 text-white shadow" : "text-slate-200 hover:bg-white/10"}`}>Live</button>
              </div>
              <button type="button" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-50" disabled={busy || pendingBids > 0} onClick={() => { setResetPin(""); setResetDialogOpen(true); }}>Reset</button>
              {data.tournament.status === "setup" && <button className={`${buttonClass} rounded-xl px-5`} disabled={busy} onClick={() => void action({ action: "start" })}>Start auction</button>}
              {data.tournament.status !== "completed" && data.tournament.status !== "setup" && <button className="rounded-xl border border-red-300/50 px-4 py-2.5 text-sm font-bold text-red-200 hover:bg-red-400/10 disabled:opacity-50" disabled={busy} onClick={() => void action({ action: "complete" })}>Complete auction</button>}
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Available", count: availablePlayers.length, color: "text-sky-300", dot: "bg-sky-400", detail: `${availablePlayers.length - selectablePlayers.length} on hold` },
              { label: "Sold", count: soldPlayers, color: "text-emerald-300", dot: "bg-emerald-400", detail: "Assigned to teams" },
              { label: "Unsold", count: unsoldPlayers, color: "text-rose-300", dot: "bg-rose-400", detail: "Awaiting re-auction" },
              { label: "Teams", count: data.teams.length, color: "text-orange-300", dot: "bg-orange-400", detail: "Registered teams" },
            ].map(({ label, count, color, dot, detail }) => <div key={label} className="rounded-2xl border border-white/10 bg-slate-950/30 px-4 py-4 shadow-sm sm:px-5">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-300"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />{label}</p>
              <p className={`mt-2 text-3xl font-black tabular-nums tracking-tight ${color}`}>{count}</p>
              <p className="mt-1 text-xs text-slate-400">{detail}</p>
            </div>)}
          </div>

          {data.tournament.status === "live" && (
            <>
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 shadow-lg shadow-black/10 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div><p className="text-[11px] font-black uppercase tracking-[0.2em] text-orange-300">Auction controls</p><h3 className="mt-1 text-lg font-black tracking-tight text-white">Player queue</h3><p className="mt-1 text-sm text-slate-400">Choose how players are called and manage unsold players.</p></div>
                  <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-orange-300/20 bg-orange-400/10 px-3 py-1.5 text-xs font-bold text-orange-200"><span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-300" /><span className="break-words">Active: {appliedSelectionCategory || "All categories"}</span></span>
                </div>
                <div className="mt-5 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <div className="min-w-0"><p className="mb-2 text-xs font-bold text-slate-300">Selection method</p><ViewerSelect variant="admin-dark" label="Selection method" value={selectionMode} options={[{ value: "random", label: "Random player" }, { value: "sequence", label: "Player number order" }]} onChange={setSelectionMode} /></div>
                  <div className="min-w-0"><p className="mb-2 text-xs font-bold text-slate-300">Category filter</p><ViewerSelect variant="admin-dark" label="Category filter" value={selectionCategory} options={[{ value: "", label: "All categories" }, ...playerCategories.map((category) => ({ value: category, label: category }))]} onChange={setSelectionCategory} /></div>
                  <button type="button" className={`min-h-11 rounded-xl border px-5 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed ${queueSettingsDirty ? "border-orange-400 bg-orange-400 text-slate-950 hover:bg-orange-300 disabled:opacity-60" : "border-white/10 bg-white/5 text-slate-400"}`} disabled={busy || !queueSettingsDirty} onClick={applyQueueSettings}>{queueSettingsDirty ? "Apply changes" : "Applied"}</button>
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-400">{queueSettingsDirty ? "Apply changes to use the selected category for the queue and re-auction." : appliedSelectionCategory ? `Selected category: ${appliedSelectionCategory} · ${queueUnsoldPlayers} unsold` : "Select and apply a category to re-auction only its unsold players."}</p>
                {availablePlayers.some((player) => player.is_on_hold && (!appliedSelectionCategory || player.category === appliedSelectionCategory)) && <p className="mt-2 text-xs font-semibold text-amber-300">Players on hold are excluded from the queue until released.</p>}
                <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-950/30 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div><p className="text-sm font-bold text-white">Unsold players</p><p className="mt-1 text-xs text-slate-400">Return unsold players to the available queue.</p></div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="min-h-11 rounded-xl border border-orange-300/30 bg-orange-400/10 px-4 py-2.5 text-sm font-bold text-orange-200 transition hover:bg-orange-400/20 disabled:cursor-not-allowed disabled:opacity-60" disabled={busy || queueSettingsDirty || !appliedSelectionCategory || queueUnsoldPlayers === 0} onClick={() => void reauctionUnsoldPlayers(appliedSelectionCategory)}>Re-auction selected category <span className="ml-1 rounded-full bg-orange-300/20 px-2 py-0.5 text-xs">{appliedSelectionCategory ? queueUnsoldPlayers : 0}</span></button>
                    <button type="button" className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60" disabled={busy || unsoldPlayers === 0} onClick={() => void reauctionUnsoldPlayers()}>Re-auction all unsold <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-xs">{unsoldPlayers}</span></button>
                  </div>
                </div>
                {!currentPlayer && <div className="mt-3 flex flex-wrap items-center gap-2">
                  {availablePlayers.length === 0 ? <span className="rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold text-slate-300">No available players</span> : <button type="button" className={`${buttonClass} min-h-11 rounded-xl px-5`} disabled={busy || pendingBids > 0 || queueSettingsDirty || !canSelectNextPlayer} onClick={() => void selectPlayer()}>Select 1st Player<span className="ml-2" aria-hidden="true">→</span></button>}
                </div>}
                {queueCompleted && <p role="status" className="mt-3 flex items-start gap-3 rounded-xl border border-emerald-300/20 bg-emerald-400/10 px-4 py-3 text-sm font-bold text-emerald-200"><span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400/20">✓</span><span>All players {appliedSelectionCategory ? `in ${appliedSelectionCategory}` : "in the queue"} are completed (sold or unsold).</span></p>}
              </div>
              <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/60 p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div><p className="text-xs font-black uppercase tracking-[0.18em] text-orange-300">On the block</p><h3 className="mt-1 text-lg font-extrabold text-white">Current player & bidding</h3></div>
                  {currentPlayer && <span className={`rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide ${currentPlayer.status === "available" ? "bg-emerald-400/15 text-emerald-300" : currentPlayer.status === "sold" ? "bg-sky-400/15 text-sky-300" : "bg-rose-400/15 text-rose-300"}`}>{currentPlayer.status === "available" ? "Bidding open" : currentPlayer.status}</span>}
                </div>
                {currentPlayer ? <>
                  <div role="group" aria-label="Current player and bid" className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-white/10 to-white/5 p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
                    {currentPlayer.status !== "available" && <AuctionResultTag status={currentPlayer.rtm_team_id ? "rtm" : currentPlayer.status} />}
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {currentPlayer.photo_url ? <AuctionImage src={currentPlayer.photo_url} alt="" width={80} height={80} className="h-16 w-16 shrink-0 rounded-xl border border-white/10 object-cover sm:h-20 sm:w-20" /> : <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-orange-400/15 text-xl font-black text-orange-200 sm:h-20 sm:w-20">{currentPlayer.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</div>}
                      <div className="min-w-0"><p className="text-xs font-black uppercase tracking-wider text-orange-300">#{currentPlayer.player_number} <span className="mx-1 text-white/30">·</span> {currentPlayer.category}</p><p className="mt-1 break-words text-xl font-black tracking-tight text-white sm:text-2xl">{currentPlayer.full_name}</p><p className="mt-1 break-words text-sm text-slate-300">{currentPlayer.role || "Player"}{currentPlayer.previous_team ? ` · ${currentPlayer.previous_team}` : ""}</p></div>
                    </div>
                    {currentPlayer.status === "available" && <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                      <div className="min-w-0 rounded-xl border border-orange-300/20 bg-slate-950/45 px-3 py-2 sm:min-w-36">
                        <p className="break-words text-[10px] font-bold uppercase tracking-wide text-slate-300">{currentTeam ? `Highest bid · ${currentTeam.name}` : "Opening price"}</p>
                        <p className="mt-0.5 break-words text-2xl font-black tracking-tight text-orange-300 sm:text-3xl">{data.tournament.current_bid ?? currentBasePrice}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-950/30 px-3 py-2 sm:text-right">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Bid increment</p>
                        <p className="mt-0.5 text-lg font-black text-white">{incrementForBid(data.tournament, data.tournament.current_bid ?? currentBasePrice)}</p>
                      </div>
                    </div>}
                  </div>
                  {currentPlayer.status === "sold" ? <div className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                    <div>
                      <p className="text-3xl font-black text-white">{currentPlayer.sold_price ?? 0} <span className="text-sm text-slate-400">points</span></p>
                      <p className="mt-1 text-sm text-slate-300">Sold to {soldTeam?.name ?? "team"}.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">{data.tournament.rtm_enabled !== false && <button type="button" disabled={busy} className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2.5 text-sm font-black text-amber-200 hover:bg-amber-300/20 disabled:opacity-50" onClick={() => setPendingRTMPlayer(currentPlayer)}>RTM</button>}<button type="button" disabled={busy} className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-50" onClick={() => void action({ action: "select_player", playerId: currentPlayer.id })}>Re-Auction</button><button type="button" disabled={busy || pendingBids > 0 || queueSettingsDirty || !canSelectNextPlayer} className="rounded-xl border border-yellow-300 bg-yellow-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void selectPlayer()}>Next Player <span aria-hidden="true">→</span></button></div>
                  </div> : currentPlayer.status === "unsold" ? <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className={buttonClass + " rounded-xl"} disabled={busy || queueSettingsDirty || !canSelectNextPlayer} onClick={() => void selectPlayer()}>Next player</button>
                    <button type="button" disabled={busy} className="rounded-xl border border-orange-300/30 bg-orange-300/10 px-4 py-2.5 text-sm font-black text-orange-200 hover:bg-orange-300/20 disabled:opacity-50" onClick={() => void reauctionUnsoldPlayers()}>Re-auction all unsold</button>
                  </div> : <>
                    <div className="mt-3 max-w-xs">
                      <label htmlFor="bid-amount" className="block text-xs font-bold text-slate-300">Set bid amount</label>
                      <div className="mt-1 flex overflow-hidden rounded-xl border border-white/15 bg-white text-slate-900 shadow-inner"><button type="button" aria-label="Decrease bid" onClick={() => adjustBid("down")} disabled={Number(bidAmount) <= minimumSelectableBid} className="w-11 border-r border-slate-200 text-xl font-black text-slate-700 disabled:opacity-40">−</button><input id="bid-amount" aria-label="Bid amount" value={bidAmount} onChange={(event) => setBidDraft({ key: bidDraftKey, value: event.target.value })} onKeyDown={(event) => { if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); adjustBid(event.key === "ArrowUp" ? "up" : "down"); } }} type="number" min={minimumSelectableBid} step="any" className="bid-amount h-11 min-w-0 flex-1 px-3 text-base font-black outline-none" /><button type="button" aria-label="Increase bid" onClick={() => adjustBid("up")} className="w-11 border-l border-slate-200 text-xl font-black text-slate-700">+</button></div>
                    </div>
                    {data.tournament.current_bid != null && <p className="mt-2 text-xs text-slate-400">To correct the bid, enter a lower amount and select the team. Higher bids follow the configured increment.</p>}
                    <div className="mt-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-300">Choose a team to place the bid{pendingBids > 0 ? " · Updating" : ""}</p>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">{data.teams.map((team) => {
                        const maxBid = maximumBidForTeam(team);
                        const overBudget = Number(bidAmount) > maxBid;
                        const atCategoryLimit = categoryLimitReached(team);
                        const leading = team.id === data.tournament.current_bid_team_id;
                        return <button key={team.id} type="button" disabled={busy || pendingBids > 0 || Number(bidAmount) < minimumSelectableBid || overBudget || atCategoryLimit} title={atCategoryLimit ? `Maximum ${currentCategory?.max_players ?? 0} players in this category` : `Maximum bid ${maxBid} · reserve ${reserveForTeam(team)}`} className={`flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed sm:p-3 ${leading ? "border-emerald-400/80 bg-emerald-500/20 ring-1 ring-emerald-400/50 disabled:opacity-70" : "border-white/10 bg-white/5 hover:border-orange-300/50 hover:bg-orange-400/10 disabled:opacity-40"}`} onClick={() => void placeTeamBid(team)}><TeamMark name={team.name} logoUrl={team.logo_url} size="sm" /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-black text-white">{team.name}</span>{leading && <span className="block text-[10px] font-black uppercase text-emerald-300">Highest bid</span>}<span className="mt-0.5 block text-[10px] font-semibold text-slate-400">{atCategoryLimit ? "Player Category Fulfilled" : `Balance ${team.points_remaining} · Max ${maxBid}`}</span></span></button>;
                      })}</div>
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-3">
                      <button type="button" disabled={busy || pendingBids > 0 || !data.tournament.current_bid_team_id} className="min-h-12 rounded-xl border border-green-300 bg-green-600 px-4 py-2.5 text-base font-extrabold text-white shadow-sm transition hover:bg-green-500 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void action({ action: "finalize", result: "sold" })}>✓ Sold</button>
                      <button type="button" disabled={busy || pendingBids > 0} className="min-h-12 rounded-xl border border-red-300 bg-red-600 px-4 py-2.5 text-base font-extrabold text-white shadow-sm transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void action({ action: "finalize", result: "unsold" })}>Unsold</button>
                      <button type="button" disabled={busy || pendingBids > 0 || queueSettingsDirty || !canSelectNextPlayer} className="min-h-12 rounded-xl border border-yellow-300 bg-yellow-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void selectPlayer()}>Next Player <span aria-hidden="true">→</span></button>
                    </div>
                  </>}
                </> : <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-6 text-center"><div><div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-orange-400/10 text-2xl text-orange-300">↑</div><p className="mt-3 text-base font-bold text-white">Waiting for the next player</p><p className="mt-1 text-sm text-slate-400">Use the player queue above to call someone to the block.</p></div></div>}
              </div>
            </>
          )}
        </section>}

        {view === "run" && <section className="mt-7 overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
          <div className="flex flex-col justify-between gap-4 bg-gradient-to-r from-slate-950 to-slate-800 px-5 py-5 text-white sm:flex-row sm:items-center sm:px-7">
            <div><p className="text-[11px] font-black uppercase tracking-[0.2em] text-orange-300">Auction roster</p><h2 className="mt-1 text-xl font-black tracking-tight">Player pool status</h2><p className="mt-1 text-sm text-slate-300">{data.tournament.status !== "setup" ? "Player imports are available before the auction starts." : "Search and manage players in the auction."}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              {whatsappEnabled && <button type="button" onClick={() => void loadSaleTestStatus()} disabled={saleTestLoading} className="min-h-11 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300 disabled:opacity-50">{saleTestLoading ? "Refreshing…" : "Refresh WhatsApp status"}</button>}
              <button type="button" aria-expanded={playerPoolExpanded} aria-controls="player-pool-content" onClick={() => setPlayerPoolExpanded((expanded) => !expanded)} className="min-h-11 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300">{playerPoolExpanded ? "Hide player pool" : "Show player pool"} <span aria-hidden="true">{playerPoolExpanded ? "−" : "+"}</span></button>
              <label className={`inline-flex cursor-pointer items-center ${buttonClass} ${busy || data.tournament.status !== "setup" ? "cursor-not-allowed opacity-50" : ""}`}>{busy ? "Working…" : "Upload player list (Excel)"}<input type="file" accept=".xlsx,.xls" disabled={busy || data.tournament.status !== "setup"} className="sr-only" onChange={(event) => void importPlayers(event)} /></label>
            </div>
          </div>
          <div id="player-pool-content" hidden={!playerPoolExpanded}>
          <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-4 sm:px-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                <span className="mr-1 text-xs font-black uppercase tracking-wider text-slate-500">Filter</span>
                <div className="sm:w-56"><ViewerSelect variant="admin-light" alwaysBelow label="Player search type" value={playerPoolSearchMode} options={[{ value: "name", label: "Search by Name" }, { value: "number", label: "Search by Player Number" }]} onChange={setPlayerPoolSearchMode} /></div>
                {whatsappEnabled && <div className="sm:w-48"><ViewerSelect variant="admin-light" alwaysBelow label="WhatsApp status filter" value={whatsappFilter} options={[{ value: "all", label: "WhatsApp: All" }, { value: "accepted", label: "WhatsApp: Accepted" }, { value: "rejected", label: "WhatsApp: Rejected" }, { value: "not_sent", label: "WhatsApp: Not sent" }]} onChange={setWhatsappFilter} /></div>}
                <input
                  value={playerPoolFilter}
                  onChange={(event) => setPlayerPoolFilter(event.target.value)}
                  aria-label={playerPoolSearchMode === "name" ? "Search player name" : "Search player number"}
                  placeholder={playerPoolSearchMode === "name" ? "Search player name…" : "Search player number…"}
                  className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(playerPoolFilter || whatsappFilter !== "all") && <button type="button" onClick={() => { setPlayerPoolFilter(""); setWhatsappFilter("all"); }} className="min-h-9 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-black uppercase tracking-wide text-orange-700 transition hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Clear filters</button>}
                <p className="w-fit rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-black uppercase tracking-wide text-slate-500">{filteredPlayerPool.length} results</p>
              </div>
            </div>
          </div>
          <div className="max-h-[480px] min-h-[260px] overflow-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-black uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">#</th><th className="px-4 py-3">Player</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Status</th>{whatsappEnabled && <th className="px-4 py-3">WhatsApp</th>}<th className="px-4 py-3">Team</th><th className="px-4 py-3">Sold for</th><th className="px-4 py-3">Actions</th></tr></thead>
              <tbody>{filteredPlayerPool.map((player) => <tr key={player.id} className={`border-t border-slate-100 transition ${currentPlayer?.id === player.id ? "bg-orange-50" : "hover:bg-slate-50/80"}`}>
                <td className="px-5 py-4 font-bold text-slate-400">{player.player_number}</td>
                <td className="px-4 py-4 font-bold text-slate-900"><PlayerName key={player.photo_url} player={player} /></td>
                <td className="px-4 py-4"><span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">{player.category}</span></td>
                <td className="px-4 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ${player.is_on_hold ? "bg-amber-50 text-amber-700" : player.status === "sold" ? "bg-emerald-50 text-emerald-700" : player.status === "unsold" ? "bg-rose-50 text-rose-700" : "bg-sky-50 text-sky-700"}`}>{player.is_on_hold ? "On hold" : player.status}</span></td>
                {whatsappEnabled && <td className="px-4 py-4"><WhatsappStatusBadge status={whatsappByPlayer.get(player.id)} /></td>}
                <td className="px-4 py-4 text-slate-600">{data.teams.find((team) => team.id === player.sold_team_id)?.name ?? "—"}</td>
                <td className="px-4 py-4 font-bold tabular-nums text-slate-700">{player.sold_price ?? "—"}</td>
                <td className="px-4 py-4"><div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || data.tournament.status !== "live" || currentPlayer?.id === player.id || player.is_on_hold} onClick={() => void selectPlayerFromTable(player)} className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 transition hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50">{currentPlayer?.id === player.id ? "On block" : player.status === "available" ? "Call player" : "Re-auction"}</button>
                  {player.status === "available" && <button type="button" aria-label={`${player.is_on_hold ? "Release" : "Hold"} ${player.full_name}`} disabled={busy || currentPlayer?.id === player.id} title={currentPlayer?.id === player.id ? "The player on the block cannot be held." : undefined} onClick={() => void setPlayerHold(player)} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50">{player.is_on_hold ? "Release hold" : "Hold player"}</button>}
                  <button type="button" disabled={busy} onClick={() => void openPlayerEditor(player)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">Edit</button>
                </div></td>
              </tr>)}</tbody>
            </table>
          </div>
          </div>
        </section>}
        {editingTeam && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-4">
          <form onSubmit={saveTeam} className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-orange-700">Team settings</p><h2 className="mt-1 text-xl font-black text-slate-950">Update team</h2></div><button type="button" onClick={() => setEditingTeam(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold">Close</button></div>
            <label className="mt-5 block text-xs font-bold text-slate-600">Team name<input value={editingTeam.name} onChange={(event) => setEditingTeam({ ...editingTeam, name: event.target.value })} className={inputClass} maxLength={120} required /></label>
            <label className="mt-3 block text-xs font-bold text-slate-600">Team logo URL<input value={editingTeam.logo_url ?? ""} onChange={(event) => setEditingTeam({ ...editingTeam, logo_url: event.target.value || null })} className={inputClass} placeholder="https://…" /></label>
            <label className="mt-3 block text-xs font-bold text-slate-600">RTM count<input type="number" min="0" step="1" value={editingTeam.rtm_count ?? 0} onChange={(event) => setEditingTeam({ ...editingTeam, rtm_count: Number(event.target.value) || 0 })} className={inputClass} /></label>
            <div className="mt-3 flex items-center gap-3"><label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={(event) => void uploadEditedTeamLogo(event)} /></label><TeamMark name={editingTeam.name} logoUrl={editingTeam.logo_url} size="sm" /></div>
            <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setEditingTeam(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold">Cancel</button><button disabled={busy} className={buttonClass}>{busy ? "Saving…" : "Save team"}</button></div>
          </form>
        </div>}
        {editingSponsor && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-4">
          <form onSubmit={saveSponsor} className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-orange-700">Sponsor settings</p><h2 className="mt-1 text-xl font-black text-slate-950">Update sponsor</h2></div><button type="button" onClick={() => setEditingSponsor(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold">Close</button></div>
            <label className="mt-5 block text-xs font-bold text-slate-600">Sponsor name<input value={editingSponsor.name} onChange={(event) => setEditingSponsor({ ...editingSponsor, name: event.target.value })} className={inputClass} maxLength={120} required /></label>
            <label className="mt-3 block text-xs font-bold text-slate-600">Sponsor title (optional)<input value={editingSponsor.sponsor_title ?? ""} onChange={(event) => setEditingSponsor({ ...editingSponsor, sponsor_title: event.target.value || null })} className={inputClass} maxLength={120} placeholder="Title Partner, Beverage Partner…" /></label>
            <label className="mt-3 block text-xs font-bold text-slate-600">Logo image URL<input value={editingSponsor.logo_url ?? ""} onChange={(event) => setEditingSponsor({ ...editingSponsor, logo_url: event.target.value || null })} className={inputClass} placeholder="https://…" /></label>
            <label className="mt-3 block text-xs font-bold text-slate-600">Website URL<input value={editingSponsor.website_url ?? ""} onChange={(event) => setEditingSponsor({ ...editingSponsor, website_url: event.target.value || null })} className={inputClass} placeholder="https://…" /></label>
            <div className="mt-3 flex items-center gap-3"><label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={(event) => void uploadEditedSponsorLogo(event)} /></label>{editingSponsor.logo_url && <AuctionImage src={editingSponsor.logo_url} alt="Sponsor logo preview" width={32} height={32} className="h-8 w-8 object-contain" />}</div>
            <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setEditingSponsor(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold">Cancel</button><button disabled={busy} className={buttonClass}>{busy ? "Saving…" : "Save sponsor"}</button></div>
          </form>
        </div>}
        {data.tournament.rtm_enabled !== false && pendingRTMPlayer && <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setPendingRTMPlayer(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="rtm-title" className="w-full max-w-xl animate-in zoom-in-95 rounded-2xl border border-white/70 bg-white p-6 shadow-2xl duration-200">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-amber-700">RTM</p>
                <h2 id="rtm-title" className="mt-1 text-xl font-black text-slate-950">Choose a team for {pendingRTMPlayer.full_name}</h2>
              </div>
              <button type="button" disabled={busy} onClick={() => setPendingRTMPlayer(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700">Close</button>
            </div>
            <p className="mt-2 text-sm text-slate-600">Only teams that still have RTM available and can afford the current price are enabled.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {data.teams.filter((team) => team.id !== pendingRTMPlayer.sold_team_id).map((team) => {
                const rtmCategory = data.categories.find((category) => category.id === pendingRTMPlayer.category_id);
                const reserve = reserveForTeam(team, pendingRTMPlayer.category_id);
                const maximumBid = Math.max(0, Number(team.points_remaining) - reserve + (team.rtm_count ?? 0) * (rtmCategory?.base_price ?? data.tournament.base_price));
                const isEligible = (team.rtm_count ?? 0) > 0 && !categoryLimitReached(team, pendingRTMPlayer.category_id) && Number(pendingRTMPlayer.sold_price ?? 0) <= maximumBid;
                return <button key={team.id} type="button" disabled={busy || !isEligible} onClick={() => void applyTeamRTM(team)} className={`rounded-xl border p-3 text-left transition ${isEligible ? "border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-400" : "border-slate-200 bg-slate-100 text-slate-400 opacity-60"}`}>
                  <div className="flex items-center justify-between gap-3"><span className="font-bold">{team.name}</span>{(team.rtm_count ?? 0) > 0 ? <span className="rounded-full bg-white px-2 py-1 text-[10px] font-black uppercase tracking-wide text-amber-700">RTM x{team.rtm_count}</span> : <span className="rounded-full bg-slate-200 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-slate-500">Exhausted</span>}</div>
                  <p className="mt-2 text-xs">Max bid: {maximumBid}</p>
                  <p className="text-xs">Balance: {team.points_remaining}</p>
                </button>;
              })}
            </div>
            {data.teams.filter((team) => team.id !== pendingRTMPlayer.sold_team_id).length === 0 && <p className="mt-5 text-sm text-slate-600">There are no other teams in this tournament.</p>}
          </section>
        </div>}
        {pendingReauctionPlayer && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setPendingReauctionPlayer(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="reauction-title" className="w-full max-w-md animate-in zoom-in-95 rounded-2xl border border-white/70 bg-white p-6 shadow-2xl duration-200">
            <div className="flex items-start gap-4">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-orange-100 text-2xl">
                {pendingReauctionPlayer.photo_url ? <AuctionImage src={pendingReauctionPlayer.photo_url} alt="" width={56} height={56} className="h-14 w-14 object-cover" /> : "🏏"}
              </div>
              <div className="min-w-0"><p className="text-xs font-black uppercase tracking-wider text-orange-700">Player action</p><h2 id="reauction-title" className="mt-1 text-xl font-black text-slate-950">Re-auction player?</h2><p className="mt-1 font-bold text-slate-800">{pendingReauctionPlayer.full_name}</p><p className="mt-2 text-sm leading-relaxed text-slate-600">This player was previously sold to {data.teams.find((team) => team.id === pendingReauctionPlayer.sold_team_id)?.name ?? "a team"} for {pendingReauctionPlayer.sold_price ?? 0} points. Re-auctioning returns those points to that team.</p></div>
            </div>
            <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setPendingReauctionPlayer(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button><button type="button" disabled={busy} onClick={() => void confirmReauction()} className={buttonClass}>{busy ? "Updating…" : "Re-auction player"}</button></div>
          </section>
        </div>}
        {pendingDeleteTeam && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setPendingDeleteTeam(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-team-title" className="w-full max-w-md animate-in zoom-in-95 rounded-2xl border border-white/70 bg-white p-6 shadow-2xl duration-200">
            <p className="text-xs font-black uppercase tracking-wider text-red-700">Team settings</p><h2 id="delete-team-title" className="mt-1 text-xl font-black text-slate-950">Delete {pendingDeleteTeam.name}?</h2><p className="mt-2 text-sm leading-relaxed text-slate-600">This removes the team from this tournament. You can only delete a team before the auction starts.</p>
            <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setPendingDeleteTeam(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button><button type="button" disabled={busy} onClick={() => void confirmDeleteTeam()} className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-red-700 disabled:opacity-50">{busy ? "Deleting…" : "Delete team"}</button></div>
          </section>
        </div>}
        {pendingDeleteSponsor && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setPendingDeleteSponsor(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-sponsor-title" className="w-full max-w-md animate-in zoom-in-95 rounded-2xl border border-white/70 bg-white p-6 shadow-2xl duration-200">
            <p className="text-xs font-black uppercase tracking-wider text-red-700">Sponsor settings</p><h2 id="delete-sponsor-title" className="mt-1 text-xl font-black text-slate-950">Delete {pendingDeleteSponsor.name}?</h2><p className="mt-2 text-sm leading-relaxed text-slate-600">This removes the sponsor from this tournament and its public auction pages.</p>
            <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setPendingDeleteSponsor(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button><button type="button" disabled={busy} onClick={() => void confirmDeleteSponsor()} className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-red-700 disabled:opacity-50">{busy ? "Deleting…" : "Delete sponsor"}</button></div>
          </section>
        </div>}
        {pendingDeletePlayer && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setPendingDeletePlayer(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-player-title" className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-6 shadow-2xl">
            <p className="text-xs font-black uppercase tracking-wider text-red-700">Player settings</p>
            <h2 id="delete-player-title" className="mt-1 text-xl font-black text-slate-950">Delete {pendingDeletePlayer.full_name}?</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">This permanently removes player #{pendingDeletePlayer.player_number} from this tournament. Players can only be deleted before the auction starts.</p>
            <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setPendingDeletePlayer(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button><button type="button" disabled={busy} onClick={() => void confirmDeletePlayer()} className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-red-700 disabled:opacity-50">{busy ? "Deleting…" : "Delete player"}</button></div>
          </section>
        </div>}
        {resetDialogOpen && <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="reset-auction-title" className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-6 shadow-2xl">
            <p className="text-xs font-black uppercase tracking-wider text-red-700">Auction reset</p>
            <h2 id="reset-auction-title" className="mt-1 text-xl font-black text-slate-950">Reset this auction?</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">All players will return to available, team budgets and used RTMs will be restored, and the auction will return to setup. Teams, players, categories, and sponsors will be kept.</p>
            {data.tournament.auction_mode === "live" && <label className="mt-4 block text-xs font-bold text-slate-600">Admin password<input type="password" autoComplete="current-password" value={resetPin} onChange={(event) => setResetPin(event.target.value)} className={inputClass} required /></label>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={busy} onClick={() => setResetDialogOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button>
              <button type="button" disabled={busy || (data.tournament.auction_mode === "live" && !resetPin)} onClick={() => void confirmAuctionReset()} className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-red-700 disabled:opacity-50">{busy ? "Resetting…" : "Reset auction"}</button>
            </div>
          </section>
        </div>}
        {pendingMode && <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="mode-change-title" className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-6 shadow-2xl">
            <p className="text-xs font-black uppercase tracking-wider text-orange-700">Auction mode</p>
            <h2 id="mode-change-title" className="mt-1 text-xl font-black text-slate-950">Switch to {pendingMode === "live" ? "Live" : "Trial Mode"}?</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Enter the admin password to confirm this mode change.</p>
            <label className="mt-4 block text-xs font-bold text-slate-600">Admin password<input type="password" autoComplete="current-password" value={modePin} onChange={(event) => setModePin(event.target.value)} className={inputClass} required /></label>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={busy} onClick={() => { setPendingMode(null); setModePin(""); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700">Cancel</button>
              <button type="button" disabled={busy || !modePin} onClick={() => void confirmAuctionModeChange()} className={buttonClass}>{busy ? "Saving…" : "Switch mode"}</button>
            </div>
          </section>
        </div>}
        {editingPlayer && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-4">
          <form onSubmit={savePlayer} className="my-auto max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-orange-700">Player editor</p><h2 className="mt-1 text-xl font-black text-slate-950">{editingPlayer.full_name}</h2></div><button type="button" onClick={() => setEditingPlayer(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold">Close</button></div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">Player number<input type="number" min={1} value={editingPlayer.player_number} onChange={(event) => updateEditingPlayer("player_number", Number(event.target.value))} className={inputClass} required /></label>
              <label className="text-xs font-bold text-slate-600">Full name<input value={editingPlayer.full_name} onChange={(event) => updateEditingPlayer("full_name", event.target.value)} className={inputClass} maxLength={160} required /></label>
              <label className="text-xs font-bold text-slate-600">Category<select value={editingPlayer.category} onChange={(event) => updateEditingPlayer("category", event.target.value)} className={inputClass} required disabled={busy}>{data.categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-600">Role<input value={editingPlayer.role ?? ""} onChange={(event) => updateEditingPlayer("role", event.target.value || null)} className={inputClass} maxLength={100} /></label>
              <label className="text-xs font-bold text-slate-600">Age<input type="number" min={1} max={100} step={1} value={editingPlayer.age ?? ""} onChange={(event) => updateEditingPlayer("age", event.target.value === "" ? null : Number(event.target.value))} className={inputClass} /></label>
              <label className="text-xs font-bold text-slate-600">Batting style<input value={editingPlayer.batting_style ?? ""} onChange={(event) => updateEditingPlayer("batting_style", event.target.value || null)} className={inputClass} maxLength={100} /></label>
              <label className="text-xs font-bold text-slate-600">Bowling style<input value={editingPlayer.bowling_style ?? ""} onChange={(event) => updateEditingPlayer("bowling_style", event.target.value || null)} className={inputClass} maxLength={100} /></label>
              <label className="text-xs font-bold text-slate-600">Previous team<input value={editingPlayer.previous_team ?? ""} onChange={(event) => updateEditingPlayer("previous_team", event.target.value || null)} className={inputClass} maxLength={120} /></label>
              <label className="text-xs font-bold text-slate-600">WhatsApp mobile number<input type="tel" value={editingPlayer.whatsapp_number} onChange={(event) => updateEditingPlayer("whatsapp_number", event.target.value)} className={inputClass} placeholder="+919876543210" pattern="\+[1-9][0-9]{6,14}" title="Enter + followed by the country code and number." /><span className="mt-1 block font-normal">Include + and country code. Existing notification consent is unchanged.</span></label>
              <label className="text-xs font-bold text-slate-600">Player photo URL<input value={editingPlayer.photo_url ?? ""} onChange={(event) => updateEditingPlayer("photo_url", event.target.value || null)} className={inputClass} /></label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                {editingPlayer.photo_url && <AuctionImage src={editingPlayer.photo_url} alt={`${editingPlayer.full_name} photo preview`} width={64} height={64} className="h-16 w-16 rounded-lg border border-slate-200 object-cover" />}
                <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Upload replacement photo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={(event) => void uploadEditedPlayerPhoto(event)} /></label>
                <p className="text-xs text-slate-500">JPG, PNG, or WebP up to 10 MB. The uploaded photo replaces the current one when you save.</p>
              </div>
            </div>
            {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
            <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setEditingPlayer(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold">Cancel</button><button disabled={busy} className={buttonClass}>{busy ? "Saving…" : "Save player"}</button></div>
          </form>
        </div>}
      </div>
    </main>
  );
}
