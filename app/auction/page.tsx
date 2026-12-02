"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AuctionImage from "@/app/components/AuctionImage";
import { useMainSite } from "./useMainSite";

type Tournament = { id: string; slug: string; name: string; status: string; tournament_logo_url: string | null };

function getStatusAppearance(status: string) {
  if (status === "live") return { label: "Live now", className: "bg-emerald-50 text-emerald-800 ring-emerald-600/20", dotClassName: "bg-emerald-500" };
  if (status === "paused") return { label: "Paused", className: "bg-amber-50 text-amber-800 ring-amber-600/20", dotClassName: "bg-amber-500" };
  if (status === "completed") return { label: "Completed", className: "bg-slate-100 text-slate-600 ring-slate-500/20", dotClassName: "bg-slate-400" };
  return { label: status, className: "bg-blue-50 text-blue-800 ring-blue-600/20", dotClassName: "bg-blue-500" };
}

function getTournamentInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "AU";
}

export default function AuctionsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const isMainSite = useMainSite();
  useEffect(() => {
    let active = true;
    fetch("/api/auctions", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load auctions.");
        if (active) setTournaments(result.tournaments);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load auctions."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const liveCount = tournaments.filter((item) => item.status === "live").length;

  return <main className="min-h-screen bg-[#f4f6fa] text-slate-950">
    <section className="relative isolate overflow-hidden bg-[#091629] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-48 h-[34rem] w-[34rem] rounded-full bg-orange-500/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 left-1/3 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-8 sm:pb-20">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-[4.5rem] shrink-0 place-items-center rounded-xl bg-white p-1.5 shadow-lg shadow-black/15">
              <AuctionImage src="/beyond-auctions-logo.png" alt="Beyond Auctions" width={96} height={64} className="h-full w-full object-contain" />
            </span>
            <span className="hidden text-xs font-extrabold uppercase tracking-[0.2em] text-slate-300 sm:block">Tournament hub</span>
          </div>
          {isMainSite && <Link href="/tournaments" className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-white transition hover:border-orange-300/50 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300">← MH Sports</Link>}
        </header>

        <div className="mt-12 max-w-3xl sm:mt-16">
          <p className="inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-orange-300/10 px-3 py-1.5 text-xs font-extrabold uppercase tracking-[0.16em] text-orange-200">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-orange-400 shadow-[0_0_12px_rgba(251,146,60,0.8)]" />
            The tournament auction desk
          </p>
          <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl">Every pick.<br /><span className="text-orange-300">Every team.</span> All live.</h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">Follow the bids, team squads, and tournament action from one place.</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-semibold text-slate-300">
            <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />{loading ? "Checking live boards" : `${liveCount} live ${liveCount === 1 ? "auction" : "auctions"}`}</span>
            <span className="h-1 w-1 rounded-full bg-slate-600" aria-hidden="true" />
            <span>Live status · Squads · Results</span>
          </div>
        </div>
      </div>
    </section>

    <section id="tournaments" className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-14">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-700">On the board</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Public tournaments</h2>
        </div>
        {!loading && !error && tournaments.length > 0 && <span className="rounded-full bg-white px-3 py-1.5 text-sm font-bold text-slate-600 ring-1 ring-slate-200">{tournaments.length} {tournaments.length === 1 ? "tournament" : "tournaments"}</span>}
      </div>

      {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-800">{error}</p>}
      {loading && <div role="status" aria-label="Loading tournaments" className="grid gap-4 md:grid-cols-2">
        {[0, 1].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"><div className="flex gap-4"><span className="h-16 w-16 rounded-xl bg-slate-100" /><span className="flex-1 space-y-3 py-2"><span className="block h-4 w-2/3 rounded bg-slate-100" /><span className="block h-3 w-5/6 rounded bg-slate-100" /></span></div></div>)}
      </div>}
      {!loading && !error && tournaments.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <span aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-50 text-2xl text-orange-700">🏏</span>
        <h3 className="mt-4 text-lg font-extrabold">No public auctions just yet</h3>
        <p className="mt-1 text-sm text-slate-500">When a tournament auction opens, you’ll find its live board here.</p>
      </div>}
      {!loading && !error && tournaments.length > 0 && <div className="grid gap-4 md:grid-cols-2">
        {tournaments.map((item) => {
          const status = getStatusAppearance(item.status);
          return <Link key={item.id} href={`/auction/${item.slug}`} className="group relative flex min-h-36 items-center gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-orange-200 hover:shadow-xl hover:shadow-slate-900/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 sm:gap-5 sm:p-6">
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-orange-300 to-orange-600 opacity-0 transition group-hover:opacity-100" />
            <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50 sm:h-[4.5rem] sm:w-[4.5rem]">
              {item.tournament_logo_url
                ? <AuctionImage src={item.tournament_logo_url} alt={`${item.name} logo`} width={96} height={96} className="h-full w-full object-contain p-1.5" />
                : <span aria-hidden="true" className="text-xl font-black tracking-tight text-slate-500">{getTournamentInitials(item.name)}</span>}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-lg font-black tracking-tight text-slate-900 sm:text-xl">{item.name}</span>
              <span className="mt-1 block text-sm text-slate-500">Teams, player list, and auction status</span>
              <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ring-1 ring-inset ${status.className}`}>
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.dotClassName}`} />
                {status.label}
              </span>
            </span>
            <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-50 text-slate-400 transition group-hover:bg-orange-50 group-hover:text-orange-700">→</span>
          </Link>;
        })}
      </div>}
      <p className="mt-10 text-center text-xs font-medium text-slate-400">Powered by <span className="font-bold text-slate-500">Beyond Auctions</span></p>
      <nav aria-label="Privacy links" className="mt-3 flex justify-center gap-5 text-xs font-semibold text-slate-500">
        <Link href="/auction/privacy" className="hover:text-orange-700">Privacy policy</Link>
        <Link href="/auction/datadeletion" className="hover:text-orange-700">Data deletion</Link>
      </nav>
    </section>
  </main>;
}
