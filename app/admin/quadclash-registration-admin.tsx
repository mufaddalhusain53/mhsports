"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import AuctionImage from "@/app/components/AuctionImage";
import { useVisibleRefresh } from "./use-visible-refresh";

type RegisteredPlayer = {
  id: number;
  first_name: string;
  last_name: string;
  phone_number: string;
  age: number;
  its_id: string;
  season1_team: string;
  role: string;
  batting_style: string;
  bowling_style: string;
  photo_url: string;
  auction_available: boolean;
  created_at: string;
};

function DeleteIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>;
}

function AuctionAvailabilityButton({ player, disabled, saving, onToggle }: {
  player: RegisteredPlayer;
  disabled: boolean;
  saving: boolean;
  onToggle: () => void;
}) {
  const action = player.auction_available ? "Mark as Inactive" : "Mark as Available";
  const status = player.auction_available ? "Available for auction" : "Inactive";
  return <button
    type="button"
    aria-label={`${player.first_name} ${player.last_name}: ${status}. ${action}`}
    title={`${status} — ${action}`}
    onClick={onToggle}
    disabled={disabled}
    className={`grid size-9 shrink-0 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50 ${
      player.auction_available ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-slate-200 text-slate-600 hover:bg-slate-300"
    }`}
  >
    {saving ? <span aria-hidden="true">…</span> : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
      <circle cx="12" cy="12" r="9" />
      {player.auction_available ? <path d="m8 12 2.5 2.5L16 9" /> : <path d="m8.5 8.5 7 7" />}
    </svg>}
  </button>;
}

function downloadPlayerExcel(players: RegisteredPlayer[]) {
  const rows = players.map((player, index) => ({
    "Player Number": index + 1,
    Name: `${player.first_name} ${player.last_name}`.trim(),
    Category: "",
    Role: player.role,
    Age: player.age,
    "Batting Style": player.batting_style,
    "Bowling Style": player.bowling_style,
    "Last Season Team": player.season1_team,
    "Photo URL": player.photo_url,
    WhatsappNumber: player.phone_number,
    PlayerConsent: "Yes",
    "ITS ID / Ejamat": player.its_id,
    "Auction Status": player.auction_available
      ? "Available for auction"
      : "Inactive — not available for auction",
    Registered: new Date(player.created_at).toLocaleString("en-IN"),
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet["!cols"] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 20 },
    { wch: 20 },
    { wch: 10 },
    { wch: 22 },
    { wch: 22 },
    { wch: 26 },
    { wch: 60 },
    { wch: 20 },
    { wch: 16 },
    { wch: 18 },
    { wch: 34 },
    { wch: 24 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "QC100 Players");
  XLSX.writeFile(
    workbook,
    `QC100_Player_Registrations_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export default function QuadClashRegistrationAdmin({ readOnly }: { readOnly: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [players, setPlayers] = useState<RegisteredPlayer[]>([]);
  const [nameSearch, setNameSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [updatingPlayerId, setUpdatingPlayerId] = useState<number | null>(null);
  const [deletingPlayerId, setDeletingPlayerId] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [previewingPhoto, setPreviewingPhoto] = useState<RegisteredPlayer | null>(null);
  const [expandedPlayerIds, setExpandedPlayerIds] = useState<number[]>([]);
  const [playerToDelete, setPlayerToDelete] = useState<RegisteredPlayer | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const photoDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const filteredPlayers = players.filter((player) =>
    `${player.first_name} ${player.last_name}`
      .toLowerCase()
      .includes(nameSearch.trim().toLowerCase())
  );
  const availablePlayers = players.filter(
    (player) => player.auction_available
  ).length;
  const unavailablePlayers = players.length - availablePlayers;

  useEffect(() => {
    const dialog = photoDialogRef.current;
    if (previewingPhoto && dialog && !dialog.open) dialog.showModal();
  }, [previewingPhoto]);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (playerToDelete && dialog && !dialog.open) dialog.showModal();
  }, [playerToDelete]);

  function closePhotoPreview() {
    if (photoDialogRef.current?.open) photoDialogRef.current.close();
    setPreviewingPhoto(null);
  }

  function closeDeleteDialog() {
    if (deleteDialogRef.current?.open) deleteDialogRef.current.close();
    setPlayerToDelete(null);
  }

  function togglePlayerDetails(playerId: number) {
    setExpandedPlayerIds((current) =>
      current.includes(playerId)
        ? current.filter((id) => id !== playerId)
        : [...current, playerId]
    );
  }

  async function fetchRegistrations() {
    const response = await fetch("/api/admin/quadclash100-registration", {
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error ?? "Unable to load registrations.");
    }
    return result as {
      enabled: boolean;
      players: RegisteredPlayer[];
    };
  }

  async function loadRegistrations() {
    setRefreshing(true);
    try {
      const result = await fetchRegistrations();
      setStatus("");
      setEnabled(result.enabled);
      setPlayers(result.players);
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Unable to load registrations."
      );
    } finally {
      setRefreshing(false);
    }
  }

  useVisibleRefresh(
    () => { void loadRegistrations(); },
    loading || refreshing || busy || updatingPlayerId !== null || deletingPlayerId !== null || playerToDelete !== null || previewingPhoto !== null
  );

  useEffect(() => {
    let active = true;

    fetchRegistrations()
      .then((result) => {
        if (!active) return;
        setEnabled(result.enabled);
        setPlayers(result.players);
      })
      .catch((error: unknown) => {
        if (active) {
          setStatus(
            error instanceof Error
              ? error.message
              : "Unable to load registrations."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function updateRegistrationState(nextEnabled: boolean) {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/quadclash100-registration", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Unable to update registration.");
      }
      setEnabled(result.enabled);
      setStatus(
        result.enabled
          ? "Registration form is now open to players."
          : "Registration form is now closed."
      );
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Unable to update registration."
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateAuctionAvailability(player: RegisteredPlayer) {
    const auctionAvailable = !player.auction_available;
    setUpdatingPlayerId(player.id);
    setStatus("");
    try {
      const response = await fetch("/api/admin/quadclash100-registration", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          auctionAvailable,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Unable to update player status.");
      }
      setPlayers((currentPlayers) =>
        currentPlayers.map((currentPlayer) =>
          currentPlayer.id === player.id
            ? { ...currentPlayer, auction_available: result.auctionAvailable }
            : currentPlayer
        )
      );
      setStatus(
        auctionAvailable
          ? `${player.first_name} ${player.last_name} is available for auction.`
          : `${player.first_name} ${player.last_name} marked inactive and unavailable for auction.`
      );
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Unable to update player status."
      );
    } finally {
      setUpdatingPlayerId(null);
    }
  }

  async function deletePlayer(player: RegisteredPlayer) {
    setDeletingPlayerId(player.id);
    setStatus("");
    try {
      const response = await fetch("/api/admin/quadclash100-registration", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: player.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Unable to delete registration.");
      }
      setPlayers((currentPlayers) =>
        currentPlayers.filter((currentPlayer) => currentPlayer.id !== player.id)
      );
      setStatus(`${player.first_name} ${player.last_name}'s registration and photo were deleted.`);
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Unable to delete registration."
      );
    } finally {
      setDeletingPlayerId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-gradient-to-br from-white via-white to-orange-50/50 p-4 shadow-xl shadow-slate-900/5 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-orange-700">
            Registration control
          </p>
          <h3 className="mt-1 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
            Player Registration
          </h3>
          {readOnly && (
            <p className="mt-1 max-w-2xl text-sm leading-5 text-slate-600">
              View registered players and their details.
            </p>
          )}
        </div>
        {!readOnly && <button
          type="button"
          onClick={() => void updateRegistrationState(!enabled)}
          disabled={busy || loading || refreshing}
          aria-pressed={enabled}
          className={`rounded-xl px-4 py-2.5 text-sm font-black text-white shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50 ${
            enabled
              ? "bg-red-600 hover:bg-red-700"
              : "bg-emerald-600 hover:bg-emerald-700"
          }`}
        >
          {busy
            ? "Saving…"
            : enabled
              ? "Disable Registration"
              : "Enable Registration"}
        </button>}
      </div>

      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-bold shadow-sm ${
          enabled
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-slate-200 bg-slate-50 text-slate-700"
        }`}
      >
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${enabled ? "bg-emerald-500" : "bg-slate-400"}`} />
        Form status: {enabled ? "Open to players" : "Closed"}
      </div>

      {status && (
        <p role="status" className="rounded-xl border border-slate-200 bg-white/80 p-3 text-sm font-semibold text-slate-700 shadow-sm">
          {status}
        </p>
      )}

      <div className="flex flex-col justify-between gap-3 border-t border-slate-200/80 pt-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-orange-700">Player pool</p>
          <h4 className="mt-1 text-lg font-black tracking-tight text-slate-900 sm:text-xl">
            Registered players
          </h4>
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 shadow-sm">
            <span className="font-semibold">Total registrations:</span>
            <span className="font-black text-slate-900">{players.length}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadPlayerExcel(filteredPlayers)}
            disabled={loading || refreshing || filteredPlayers.length === 0}
            className="rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ↓ Download Excel
          </button>
          <button
            type="button"
            onClick={() => void loadRegistrations()}
            disabled={loading || refreshing || busy || updatingPlayerId !== null || deletingPlayerId !== null}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 transition hover:border-orange-200 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50"
          >
            {loading || refreshing ? "Loading…" : "Refresh list"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div className="min-w-0 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white p-2.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-extrabold uppercase leading-4 tracking-wide text-emerald-800 sm:text-xs">
            Available for auction
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-900">
            {availablePlayers}
          </p>
        </div>
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-2.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-extrabold uppercase leading-4 tracking-wide text-slate-600 sm:text-xs">
            Not available for auction
          </p>
          <p className="mt-1 text-2xl font-black text-slate-900">
            {unavailablePlayers}
          </p>
        </div>
      </div>

      <label className="block max-w-md text-sm font-bold text-slate-700">
        Search player by name
        <input
          type="search"
          value={nameSearch}
          onChange={(event) => setNameSearch(event.target.value)}
          placeholder="Enter a player name"
          className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white/80 px-3.5 font-normal text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-100"
        />
      </label>

      {loading ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm font-semibold text-slate-500">
          Loading registrations…
        </p>
      ) : (
        <div role="region" aria-label="Registered players" tabIndex={0} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">
          <div className="divide-y divide-slate-100 xl:hidden">
            <div className="flex items-center gap-2.5 bg-slate-900 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-white">
              <span className="w-4 shrink-0">#</span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center text-white/65" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 7.5h3l1.5-2h7L17 7.5h3v11H4z"
                  />
                  <circle cx="12" cy="13" r="3.25" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate">Player / Number</p>
              </div>
              <span className={`${readOnly ? "w-9" : "min-[400px]:w-[124px]"} shrink-0 text-center text-[9px]`}>{readOnly ? "More" : "Actions"}</span>
            </div>
            {filteredPlayers.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">
                {players.length === 0
                  ? "No players have registered yet."
                  : "No player names match your search."}
              </p>
            ) : (
              filteredPlayers.map((player, index) => {
                const detailsExpanded = expandedPlayerIds.includes(player.id);
                const registeredAt = new Date(player.created_at).toLocaleString(
                  "en-IN",
                  {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  }
                );
                return (
                  <article key={player.id} className="bg-white">
                    <div className="flex min-w-0 flex-wrap items-center gap-2 px-3 py-3">
                      <span className="w-4 shrink-0 text-xs font-semibold text-slate-500">
                        {index + 1}
                      </span>
                      {player.photo_url ? (
                        <button
                          type="button"
                          aria-label={`View photo of ${player.first_name} ${player.last_name}`}
                          aria-haspopup="dialog"
                          onClick={() => setPreviewingPhoto(player)}
                          className="shrink-0 rounded-full outline-none transition hover:scale-105 focus-visible:ring-4 focus-visible:ring-orange-200"
                        >
                          <AuctionImage
                            src={player.photo_url}
                            alt=""
                            width={40}
                            height={40}
                            className="h-10 w-10 rounded-full border-2 border-white bg-slate-100 object-cover shadow-sm ring-1 ring-slate-200"
                          />
                        </button>
                      ) : (
                        <span
                          aria-label="No player photo"
                          className="h-10 w-10 shrink-0 rounded-full bg-slate-100 ring-1 ring-slate-200"
                        />
                      )}
                      <div className="min-w-20 flex-1">
                        <p className="break-words text-sm font-bold leading-tight text-slate-900">
                          {player.first_name} {player.last_name}
                        </p>
                        <p className="mt-0.5 break-all text-xs font-medium text-slate-600">
                          <span className="sr-only">Number: </span>
                          {player.phone_number}
                        </p>
                      </div>
                      <div className="ml-auto flex shrink-0 items-center gap-2">
                        {!readOnly && <button
                          type="button"
                          onClick={() => setPlayerToDelete(player)}
                          disabled={refreshing || updatingPlayerId !== null || deletingPlayerId !== null}
                          aria-label={`Delete registration for ${player.first_name} ${player.last_name}`}
                          aria-haspopup="dialog"
                          title="Delete registration"
                          className="grid size-9 place-items-center rounded-lg bg-red-100 font-bold text-red-700 hover:bg-red-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {deletingPlayerId === player.id ? <span aria-hidden="true">…</span> : <DeleteIcon />}
                        </button>}
                        {!readOnly && <AuctionAvailabilityButton
                          player={player}
                          disabled={refreshing || updatingPlayerId !== null || deletingPlayerId !== null}
                          saving={updatingPlayerId === player.id}
                          onToggle={() => void updateAuctionAvailability(player)}
                        />}
                        <button
                          type="button"
                          aria-label={`${detailsExpanded ? "Collapse" : "Expand"} details for ${player.first_name} ${player.last_name}`}
                          aria-expanded={detailsExpanded}
                          aria-controls={`player-details-${player.id}`}
                          onClick={() => togglePlayerDetails(player.id)}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-orange-200 bg-white text-lg font-bold leading-none text-orange-700 shadow-sm transition hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                        >
                          <span aria-hidden="true">
                            {detailsExpanded ? "−" : "+"}
                          </span>
                        </button>
                      </div>
                    </div>
                    {detailsExpanded && (
                      <div
                        id={`player-details-${player.id}`}
                        className="space-y-3 border-t border-orange-100 bg-orange-50/50 p-3"
                      >
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-100 bg-white p-3 sm:grid-cols-3">
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Age</dt>
                            <dd className="mt-1 font-semibold text-slate-800">{player.age}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">ITS ID</dt>
                            <dd className="mt-1 break-all font-mono font-semibold text-slate-800">{player.its_id}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Season 1 Team</dt>
                            <dd className="mt-1 font-semibold text-slate-800">{player.season1_team}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Role</dt>
                            <dd className="mt-1 font-semibold text-slate-800">{player.role}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Batting</dt>
                            <dd className="mt-1 font-semibold text-slate-800">{player.batting_style}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Bowling</dt>
                            <dd className="mt-1 font-semibold text-slate-800">{player.bowling_style}</dd>
                          </div>
                          <div className="col-span-2 sm:col-span-3">
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Registered</dt>
                            <dd className="mt-1 font-semibold text-slate-800">{registeredAt}</dd>
                          </div>
                        </dl>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto xl:block">
          <table className="w-full min-w-0 table-auto text-left text-xs 2xl:text-sm">
            <thead className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-slate-100">
              <tr>
                {[
                  "#",
                  "Photo",
                  "Name",
                  "Phone",
                  "Age",
                  "Role",
                  "Auction Status",
                  ...(!readOnly ? ["Action"] : []),
                ].map((heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className="whitespace-nowrap px-2 py-3 text-[10px] font-black uppercase tracking-wide 2xl:px-3 2xl:text-[11px]"
                  >
                    {heading === "Photo" ? (
                      <>
                        <span className="sr-only">Photo</span>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          aria-hidden="true"
                          className="mx-auto h-4 w-4"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M4 7.5h3l1.5-2h7L17 7.5h3v11H4z"
                          />
                          <circle cx="12" cy="13" r="3.25" />
                        </svg>
                      </>
                    ) : heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80">
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td
                    colSpan={readOnly ? 7 : 8}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    {players.length === 0
                      ? "No players have registered yet."
                      : "No player names match your search."}
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((player, index) => {
                  const detailsExpanded = expandedPlayerIds.includes(player.id);
                  const registeredAt = new Date(player.created_at).toLocaleString(
                    "en-IN",
                    {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    }
                  );
                  return (
                    <Fragment key={player.id}>
                    <tr className="align-middle odd:bg-slate-50/50 even:bg-white hover:bg-orange-50/80">
                        <td className="px-2 py-2 font-semibold text-slate-500 2xl:px-3 2xl:py-3">
                          <div className="flex items-center gap-2">
                            <span>{index + 1}</span>
                            <button
                              type="button"
                              aria-label={`${detailsExpanded ? "Collapse" : "Expand"} details for ${player.first_name} ${player.last_name}`}
                              aria-expanded={detailsExpanded}
                              aria-controls={`player-table-details-${player.id}`}
                              onClick={() => togglePlayerDetails(player.id)}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-orange-200 bg-white text-base font-bold leading-none text-orange-700 shadow-sm transition hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
                            >
                              <span aria-hidden="true">
                                {detailsExpanded ? "−" : "+"}
                              </span>
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-2 2xl:px-3 2xl:py-3">
                          {player.photo_url ? (
                            <button
                              type="button"
                              aria-label={`View photo of ${player.first_name} ${player.last_name}`}
                              aria-haspopup="dialog"
                              onClick={() => setPreviewingPhoto(player)}
                              className="block rounded-full outline-none transition hover:scale-105 focus-visible:ring-4 focus-visible:ring-orange-200"
                            >
                              <AuctionImage
                                src={player.photo_url}
                                alt=""
                                width={40}
                                height={40}
                                className="h-10 w-10 rounded-full border-2 border-white bg-slate-100 object-cover shadow-sm ring-1 ring-slate-200"
                              />
                            </button>
                          ) : (
                            <span
                              aria-label="No player photo"
                              className="block h-10 w-10 rounded-full bg-slate-100 ring-1 ring-slate-200"
                            />
                          )}
                        </td>
                        <td className="break-words px-2 py-2 font-bold text-slate-900 2xl:px-3 2xl:py-3">
                          {player.first_name} {player.last_name}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-slate-700 2xl:px-3 2xl:py-3">
                          {player.phone_number}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-slate-700 2xl:px-3 2xl:py-3">
                          {player.age}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-slate-700 2xl:px-3 2xl:py-3">
                          {player.role}
                        </td>
                        <td className="px-2 py-2 2xl:px-3 2xl:py-3">
                          {!readOnly && <AuctionAvailabilityButton
                            player={player}
                            disabled={refreshing || updatingPlayerId !== null || deletingPlayerId !== null}
                            saving={updatingPlayerId === player.id}
                            onToggle={() => void updateAuctionAvailability(player)}
                          />}
                          {readOnly && (
                            <span className={`whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-bold ${
                              player.auction_available
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}>
                              {player.auction_available ? "Available" : "Inactive"}
                            </span>
                          )}
                        </td>
                        {!readOnly && <td className="px-2 py-2 2xl:px-3 2xl:py-3">
                          <button
                            type="button"
                            onClick={() => setPlayerToDelete(player)}
                            disabled={refreshing || updatingPlayerId !== null || deletingPlayerId !== null}
                            aria-label={`Delete registration for ${player.first_name} ${player.last_name}`}
                            aria-haspopup="dialog"
                            title="Delete registration"
                            className="grid size-9 place-items-center rounded-lg bg-red-100 font-bold text-red-700 hover:bg-red-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingPlayerId === player.id ? <span aria-hidden="true">…</span> : <DeleteIcon />}
                          </button>
                        </td>}
                    </tr>
                    {detailsExpanded && (
                      <tr className="bg-orange-50/50">
                        <td
                          id={`player-table-details-${player.id}`}
                          colSpan={readOnly ? 7 : 8}
                          className="border-t border-orange-100 px-4 py-3"
                        >
                          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-100 bg-white p-3 text-xs sm:grid-cols-3 2xl:grid-cols-5">
                            <div>
                              <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">ITS ID</dt>
                              <dd className="mt-1 break-all font-mono font-semibold text-slate-800">{player.its_id}</dd>
                            </div>
                            <div>
                              <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Season 1 Team</dt>
                              <dd className="mt-1 font-semibold text-slate-800">{player.season1_team}</dd>
                            </div>
                            <div>
                              <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Batting</dt>
                              <dd className="mt-1 font-semibold text-slate-800">{player.batting_style}</dd>
                            </div>
                            <div>
                              <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Bowling</dt>
                              <dd className="mt-1 font-semibold text-slate-800">{player.bowling_style}</dd>
                            </div>
                            <div className="col-span-2 sm:col-span-3 2xl:col-span-1">
                              <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">Registered</dt>
                              <dd className="mt-1 font-semibold text-slate-800">{registeredAt}</dd>
                            </div>
                          </dl>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-registration-title"
        aria-describedby="delete-registration-description"
        onCancel={(event) => {
          event.preventDefault();
          closeDeleteDialog();
        }}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60"
      >
        {playerToDelete && (
          <div className="p-6 sm:p-7">
            <div aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-red-100 text-xl font-black text-red-700">!</div>
            <h2 id="delete-registration-title" className="mt-4 text-xl font-black tracking-tight">Delete Registration</h2>
            <p id="delete-registration-description" className="mt-2 text-sm leading-6 text-slate-600">
              Permanently delete the registration and photo for <strong className="break-words text-slate-900">{playerToDelete.first_name} {playerToDelete.last_name}</strong>? This cannot be undone.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" autoFocus onClick={closeDeleteDialog} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Cancel</button>
              <button type="button" onClick={() => {
                const player = playerToDelete;
                closeDeleteDialog();
                void deletePlayer(player);
              }} className="rounded-xl bg-red-700 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">Delete Registration</button>
            </div>
          </div>
        )}
      </dialog>

      <dialog
        ref={photoDialogRef}
        aria-labelledby="registration-photo-title"
        onCancel={(event) => {
          event.preventDefault();
          closePhotoPreview();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closePhotoPreview();
        }}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-3xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/70"
      >
        {previewingPhoto && (
          <div className="p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2
                id="registration-photo-title"
                className="text-lg font-black"
              >
                {previewingPhoto.first_name} {previewingPhoto.last_name}
              </h2>
              <button
                type="button"
                aria-label="Close photo preview"
                onClick={closePhotoPreview}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-xl font-bold text-slate-600 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                ×
              </button>
            </div>
            <div className="relative mx-auto aspect-square w-full max-w-xl overflow-hidden rounded-2xl bg-slate-950">
              <AuctionImage
                src={previewingPhoto.photo_url}
                alt={`${previewingPhoto.first_name} ${previewingPhoto.last_name} player photo`}
                width={800}
                height={800}
                className="h-full w-full object-contain"
              />
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
