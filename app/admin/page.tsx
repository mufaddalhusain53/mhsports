import Link from "next/link";
import Image from "next/image";
import { getAdminRole } from "../../lib/admin/auth";
import AdminLogin from "./admin-login";
import AdminLogoutButton from "./admin-logout-button";
import { INTER_MOHALLA_ENABLED } from "@/lib/tournament-features";

export const instant = false;

const adminPages = [
  {
    tournament: "Friendship Cup",
    logo: "/friendship-cup-logo.png",
    sections: [
      {
        title: "Leaderboard Update",
        description: "Refresh the points table or upload season leaderboard data.",
        href: "/admin/friendship-cup/leaderboard",
      },
    ],
  },
  {
    tournament: "QuadClash 100",
    logo: "/quadclash100-season2-logo.png",
    sections: [
      {
        title: "Leaderboard Update",
        description: "Upload batting, bowling, fielding, and MVP stats.",
        href: "/admin/quadclash100/leaderboard",
      },
      {
        title: "Player Registration Management",
        description: "Open or close registration and manage player entries.",
        href: "/admin/quadclash100/player-registration",
      },
      {
        title: "Jersey Form Management",
        description: "Open or close the jersey form and manage jersey requests.",
        href: "/admin/quadclash100/jersey",
      },
    ],
  },
  ...(INTER_MOHALLA_ENABLED ? [{
    tournament: "Mohalla Tournament",
    logo: null,
    sections: [
      {
        title: "Player Survey Management",
        description: "Search, filter, and export player survey responses.",
        href: "/admin/mohalla/survey",
      },
    ],
  }] : []),
  {
    tournament: "Live Auctions",
    logo: "/beyond-auctions-logo.png",
    sections: [
      {
        title: "Auction Hosting",
        description: "Create tournaments, manage teams and player pools, and host live auctions.",
        href: "/admin/auctions",
      },
    ],
  },
];

export default async function AdminPage() {
  const role = await getAdminRole();
  if (!role) {
    return <AdminLogin />;
  }
  const allowedViewerSections = new Set([
    "/admin/quadclash100/player-registration",
    "/admin/quadclash100/jersey",
    "/admin/mohalla/survey",
  ]);
  const visiblePages = adminPages.map((page) => ({
    ...page,
    sections: role === "super" ? page.sections : page.sections.filter((section) => allowedViewerSections.has(section.href)),
  })).filter((page) => page.sections.length > 0);
  const sectionCount = visiblePages.reduce((count, page) => count + page.sections.length, 0);

  return (
    <main className="min-h-screen bg-[#f4f6fa] pb-16 text-slate-950">
      <header className="relative isolate overflow-hidden bg-[#091629] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-40 h-80 w-80 rounded-full bg-orange-500/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-1/3 h-72 w-72 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-8 sm:px-8 sm:pb-16 sm:pt-10">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <p className="inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-orange-300/10 px-3 py-1.5 text-xs font-extrabold uppercase tracking-[0.16em] text-orange-200">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-orange-400" /> Beyond Boundaries
            </p>
            <AdminLogoutButton />
          </div>
          <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Admin <span className="text-orange-300">Dashboard</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300 sm:text-base">
                {role === "viewer" ? "View-only access to registration lists." : "Your events, teams, and tournament tools, all in one place."}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><p className="text-2xl font-black">{visiblePages.length}</p><p className="text-xs font-semibold text-slate-300">Workspaces</p></div>
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3"><p className="text-2xl font-black text-orange-300">{sectionCount}</p><p className="text-xs font-semibold text-slate-300">Available sections</p></div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <div className="mb-6 mt-10 flex flex-wrap items-end justify-between gap-3 sm:mt-12">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-700">Your workspace</p>
            <h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Tournament tools</h2>
            <p className="mt-2 text-sm text-slate-500">Choose a section to get started.</p>
          </div>
          {role === "viewer" && <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200">View-only access</span>}
        </div>

        <div className="grid gap-5">
          {visiblePages.map((page) => (
            <section
              key={page.tournament}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-center gap-4">
                <span className={`grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-100 p-1.5 ${page.tournament === "QuadClash 100" ? "bg-white" : "bg-slate-50"}`}>
                  {page.logo
                    ? <Image src={page.logo} alt="" width={64} height={64} className="h-full w-full object-contain" />
                    : <span aria-hidden="true" className="text-lg font-black text-slate-500">MT</span>}
                </span>
                <div className="min-w-0">
                  <h3 className="text-lg font-black tracking-tight text-slate-900 sm:text-xl">{page.tournament}</h3>
                  <p className="mt-1 text-xs font-semibold text-slate-500">{page.sections.length} {page.sections.length === 1 ? "section" : "sections"} available</p>
                </div>
              </div>
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {page.sections.map((section) => {
                  const SectionLink = section.href === "/admin/auctions" ? "a" : Link;
                  return <SectionLink
                    key={section.href}
                    href={section.href}
                    className="group flex min-w-0 items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition duration-200 hover:border-orange-200 hover:bg-orange-50/70 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 sm:p-5"
                  >
                    <span className="min-w-0">
                      <span className="block font-extrabold text-slate-900">{section.title}</span>
                      <span className="mt-2 block text-sm leading-6 text-slate-600">{section.description}</span>
                      <span className="mt-4 block text-sm font-bold text-orange-700">Open section <span aria-hidden="true">→</span></span>
                    </span>
                    <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-slate-400 ring-1 ring-slate-200 transition group-hover:bg-orange-100 group-hover:text-orange-700 group-hover:ring-orange-200">↗</span>
                  </SectionLink>;
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
