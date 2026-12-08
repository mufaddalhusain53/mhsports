import QuadClashRegistrationForm from "./registration-form";
import RegistrationHeader from "../registration-header";

const tournamentHighlights = [
  "100-ball tournament",
  "4 teams",
  "League stage + 3rd place playoff + final",
  "4 matches per team",
];

export default function Registration() {
  return (
    <main className="min-h-screen site-page-surface px-4 py-7 text-slate-950 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <RegistrationHeader
          title="Join the Player Pool"
          description="Add your details and playing profile to register for QuadClash 100 Season 2."
        />

        <section
          aria-labelledby="tournament-details"
          className="mt-7 overflow-hidden rounded-[2rem] border border-white/80 bg-white/95 shadow-xl shadow-indigo-950/5 backdrop-blur-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-gradient-to-br from-white via-white to-indigo-50/70 px-5 py-6 sm:px-8 sm:py-7">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-fuchsia-700">
                Season 2 · March 2027
              </p>
              <h2
                id="tournament-details"
                className="mt-1 text-2xl font-black tracking-tight sm:text-3xl"
              >
                Tournament information
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Everything you need to know before stepping onto the field.
              </p>
            </div>
            <div className="rounded-2xl border border-fuchsia-100 bg-white px-4 py-3 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
                Player fee
              </p>
              <p className="mt-0.5 text-lg font-black text-fuchsia-800">₹3,000</p>
            </div>
          </div>
          <div className="px-5 py-6 sm:px-8 sm:py-7">
            <h3 className="text-base font-black tracking-tight text-slate-900">
              What’s included?
            </h3>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <h4 className="font-bold">🏟 Tournament Format</h4>
                <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-slate-600">
                  {tournamentHighlights.map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <h4 className="font-bold">🍴 Food &amp; Accommodation</h4>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Food and stay included for all players.
                </p>
                <h4 className="mt-4 font-bold">👕 Kit</h4>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Official tournament jersey provided. Players have to get their
                  own white tracks.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <h4 className="font-bold">🏊 Extras</h4>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Swimming pool access.
                </p>
                <h4 className="mt-4 font-bold">📺 Live Streaming</h4>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  All matches streamed live.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <h4 className="font-bold">⚡ Experience</h4>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  A compact, high-intensity cricket tournament with competitive
                  action and great off-field comfort!
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-fuchsia-100 bg-gradient-to-r from-fuchsia-50 to-indigo-50 p-4 text-sm font-semibold leading-6 text-slate-700 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-4">
              <p>🗓 Dates: 20, 21, 22 March 2027</p>
              <p className="mt-1 sm:mt-0">
                📍 Venue: Eprashala Cricket Ground, Kasara
              </p>
            </div>

            <div className="mt-4 rounded-2xl border border-red-200/80 bg-gradient-to-r from-red-50 to-orange-50 p-4">
              <h4 className="font-black text-red-800">🚫 Important Notice</h4>
              <p className="mt-1 text-sm leading-6 text-red-800">
                Muharramat (smoking, alcohol, tobacco, etc.) are strictly
                prohibited during the tournament. Any player found violating
                this rule will be removed from the team immediately.
              </p>
            </div>
          </div>
        </section>

        <QuadClashRegistrationForm />
      </div>
    </main>
  );
}
