"use client";

import { useRef, useState } from "react";
import QuadClashRegistrationForm from "./registration-form";
import RegistrationHeader from "../registration-header";

type RegistrationStep = 1 | 2 | 3 | 4;

const tournamentHighlights = [
  "100-ball tournament",
  "4 teams",
  "League stage + 3rd place playoff + final",
  "4 matches per team",
];

export default function Registration() {
  const [step, setStep] = useState<RegistrationStep>(1);
  const progressRef = useRef<HTMLParagraphElement>(null);

  function navigateToStep(nextStep: RegistrationStep) {
    setStep(nextStep);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => progressRef.current?.focus({ preventScroll: true }));
  }

  return (
    <main className="min-h-screen site-page-surface px-4 py-7 text-slate-950 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <RegistrationHeader
          title="Join the Player Pool"
        />

        <nav aria-label="Registration progress" className="mt-6">
          <p ref={progressRef} tabIndex={-1} className="text-sm font-bold text-slate-600 outline-none">
            Step {step} of 4
          </p>
          <ol className="mt-2 grid grid-cols-2 gap-2 text-center text-xs font-bold sm:grid-cols-4 sm:text-sm">
            {["Tournament Details", "Contact Info", "Player Profile", "Consent"].map((label, index) => (
              <li
                key={label}
                aria-current={step === index + 1 ? "step" : undefined}
                className={`rounded-xl px-2 py-2 ${
                  step === index + 1
                    ? "bg-fuchsia-700 text-white"
                    : "bg-white text-slate-500"
                }`}
              >
                {label}
              </li>
            ))}
          </ol>
        </nav>

        <div hidden={step !== 1}>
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
                Tournament Details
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
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-8 w-1 rounded-full bg-fuchsia-600" />
              <h3 className="text-lg font-black tracking-tight text-slate-900">
                What’s included?
              </h3>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-fuchsia-100 bg-gradient-to-br from-fuchsia-50/80 to-white p-5 shadow-sm">
                <h4 className="flex items-center gap-3 font-extrabold text-slate-950">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-fuchsia-100 text-lg">🏟</span>
                  Tournament Format
                </h4>
                <ul className="mt-4 space-y-2 text-sm font-medium leading-6 text-slate-700">
                  {tournamentHighlights.map((highlight) => (
                    <li key={highlight} className="flex items-start gap-2">
                      <span aria-hidden="true" className="font-black text-fuchsia-700">✓</span>
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-white p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-lg">🍴</span>
                  <div>
                    <h4 className="font-extrabold text-slate-950">Food &amp; Accommodation</h4>
                    <p className="mt-1 text-sm font-medium leading-6 text-slate-700">
                      Food and stay included for all players.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-start gap-3 border-t border-indigo-100 pt-4">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-lg">👕</span>
                  <div>
                    <h4 className="font-extrabold text-slate-950">Kit</h4>
                    <p className="mt-1 text-sm font-medium leading-6 text-slate-700">
                      Jersey will be provided. Players have to get their own tracks.
                    </p>
                  </div>
                </div>
              </div>
              <div className="rounded-2xl border border-cyan-100 bg-gradient-to-br from-cyan-50/80 to-white p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-100 text-lg">🏊</span>
                  <div>
                    <h4 className="font-extrabold text-slate-950">Extras</h4>
                    <p className="mt-1 text-sm font-medium leading-6 text-slate-700">Swimming pool access.</p>
                  </div>
                </div>
                <div className="mt-4 flex items-start gap-3 border-t border-cyan-100 pt-4">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-100 text-lg">📺</span>
                  <div>
                    <h4 className="font-extrabold text-slate-950">Live Streaming</h4>
                    <p className="mt-1 text-sm font-medium leading-6 text-slate-700">All matches streamed live.</p>
                  </div>
                </div>
              </div>
              <div className="rounded-2xl border border-indigo-900 bg-gradient-to-br from-indigo-950 via-indigo-900 to-fuchsia-900 p-5 text-white shadow-sm">
                <h4 className="flex items-center gap-3 font-extrabold">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15 text-lg">⚡</span>
                  Experience
                </h4>
                <p className="mt-4 text-sm font-medium leading-6 text-indigo-50">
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
        <button
          type="button"
          onClick={() => navigateToStep(2)}
          className="mt-5 inline-flex w-full items-center justify-center rounded-2xl bg-gradient-to-r from-indigo-800 to-fuchsia-700 px-7 py-4 text-sm font-black text-white shadow-lg transition hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-700 sm:w-auto"
        >
          Continue To Contact Info →
        </button>
        </div>

        <QuadClashRegistrationForm step={step} onStepChange={navigateToStep} />
      </div>
    </main>
  );
}
