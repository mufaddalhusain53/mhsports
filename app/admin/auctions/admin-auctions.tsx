"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AuctionImage from "@/app/components/AuctionImage";

type Tournament = { id: string; slug: string; name: string; status: string; created_at: string; tournament_logo_url: string | null };

function statusStyle(status: string) {
  if (status === "live") return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  if (status === "paused") return "bg-amber-50 text-amber-700 ring-amber-600/20";
  if (status === "completed") return "bg-slate-100 text-slate-600 ring-slate-500/20";
  return "bg-blue-50 text-blue-700 ring-blue-600/20";
}

function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "AU";
}

export default function AdminAuctions() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  async function load() {
    const response = await fetch("/api/admin/auctions", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load auction tournaments.");
    setTournaments(result.tournaments);
    setLoadError("");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/auctions", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load auction tournaments.");
        if (active) setTournaments(result.tournaments);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Unable to load auctions.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function createTournament(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/auctions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create tournament.");
      setName("");
      setSlug("");
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to create tournament.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f6fa] pb-16 text-slate-950">
      <header className="relative isolate overflow-hidden bg-[#091629] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-40 h-80 w-80 rounded-full bg-orange-500/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-1/3 h-72 w-72 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-7 sm:px-8 sm:pb-16">
          <Link href="/admin" className="inline-flex items-center gap-2 text-sm font-bold text-slate-300 transition hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-300">← Admin dashboard</Link>
          <div className="mt-9 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-orange-300/10 px-3 py-1.5 text-xs font-extrabold uppercase tracking-[0.16em] text-orange-200">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-orange-400" /> Auction management
              </p>
              <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-5xl">Your auction <span className="text-orange-300">command center.</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300 sm:text-base">Create a tournament, build your teams and player pool, and bring your auction to life.</p>
            </div>
            {!loading && !loadError && <div className="flex gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><p className="text-2xl font-black">{tournaments.length}</p><p className="text-xs font-semibold text-slate-300">Tournaments</p></div>
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><p className="text-2xl font-black text-emerald-300">{tournaments.filter((item) => item.status === "live").length}</p><p className="text-xs font-semibold text-slate-300">Live now</p></div>
            </div>}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <section className="relative -mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-7">
          <div className="flex items-start gap-4">
            <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-2xl font-medium text-orange-700">+</span>
            <div><h2 className="text-lg font-black tracking-tight text-slate-900">Create a tournament</h2><p className="mt-1 text-sm text-slate-500">Start with a name. You can configure everything else later.</p></div>
          </div>
          <form onSubmit={createTournament} className="mt-6 grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
            <label className="text-sm font-bold text-slate-700">
              Tournament name
              <input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. QuadClash Season 2" className="mt-2 h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 font-normal text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20" />
            </label>
            <label className="text-sm font-bold text-slate-700">
              Public URL slug <span className="font-normal text-slate-500">(optional)</span>
              <input value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="Automatically generated from name" className="mt-2 h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 font-normal text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20" />
            </label>
            <button disabled={busy} className="h-12 rounded-xl bg-orange-600 px-6 text-sm font-extrabold text-white shadow-sm transition hover:bg-orange-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50">{busy ? "Creating…" : "Create tournament"} <span aria-hidden="true" className="ml-1">→</span></button>
            {status && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 md:col-span-3">{status}</p>}
          </form>
        </section>

        <section className="mt-10 sm:mt-12">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-black uppercase tracking-[0.18em] text-orange-700">Your workspace</p><h2 className="mt-1 text-2xl font-black tracking-tight text-slate-900">Tournaments</h2><p className="mt-1 text-sm text-slate-500">Select a tournament to manage its auction.</p></div>
            {!loading && !loadError && tournaments.length > 0 && <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200">{tournaments.length} {tournaments.length === 1 ? "tournament" : "tournaments"}</span>}
          </div>
          {loading && <p role="status" className="rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center text-sm font-semibold text-slate-500">Loading tournaments…</p>}
          {!loading && loadError && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-700">{loadError}</p>}
          {!loading && !loadError && tournaments.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center"><p className="font-extrabold text-slate-900">No auction tournaments created yet.</p><p className="mt-2 text-sm text-slate-500">Create your first tournament above to get started.</p></div>}
          {!loading && !loadError && tournaments.length > 0 && <div className="grid gap-4 md:grid-cols-2">
            {tournaments.map((item) => <Link key={item.id} href={`/admin/auctions/${item.slug}`} className="group relative flex min-w-0 items-center gap-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-orange-200 hover:shadow-xl hover:shadow-slate-900/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 sm:p-6">
              <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-orange-300 to-orange-600 opacity-0 transition group-hover:opacity-100" />
              <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100">
                {item.tournament_logo_url
                  ? <AuctionImage src={item.tournament_logo_url} alt="" width={96} height={96} className="h-full w-full object-contain p-1" />
                  : <span aria-hidden="true" className="text-lg font-black tracking-tight text-slate-600">{initials(item.name)}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-base font-black tracking-tight text-slate-900 sm:text-lg">{item.name}</span>
                <span className="mt-1 block break-all text-sm text-slate-500">/auction/{item.slug}</span>
                <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ring-1 ring-inset ${statusStyle(item.status)}`}><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />{item.status}</span>
              </span>
              <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-50 text-slate-400 transition group-hover:bg-orange-50 group-hover:text-orange-700">→</span>
            </Link>)}
          </div>}
        </section>
      </div>
    </main>
  );
}
