"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import TournamentLogo from "../../../../components/TournamentLogo";
import RegistrationError from "../registration-error";
import { SUMMARY_CONTACT_STORAGE_KEY } from "../summary-contact";

type Registration = {
  first_name: string;
  last_name: string;
  phone_number: string;
  its_id: string;
  age: number;
  season1_team: string;
  role: string;
  batting_style: string;
  bowling_style: string;
  photo_url: string;
};

function isRegistration(value: unknown): value is Registration {
  if (typeof value !== "object" || value === null) return false;
  const record = Object.fromEntries(Object.entries(value));
  return [
    "first_name", "last_name", "phone_number", "its_id", "season1_team",
    "role", "batting_style", "bowling_style", "photo_url",
  ].every((key) => typeof record[key] === "string") && typeof record.age === "number";
}

export default function RegistrationSummary() {
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [error, setError] = useState("");
  const [usingContact, setUsingContact] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadSummary() {
      const token = window.location.hash.slice(1);
      let credentials: unknown = { token };
      if (!token) {
        const savedContact = sessionStorage.getItem(SUMMARY_CONTACT_STORAGE_KEY);
        if (!savedContact) throw new Error("Enter your contact details on the registration page to view your summary.");
        try {
          credentials = JSON.parse(savedContact);
        } catch {
          throw new Error("Your saved contact details could not be read. Please return to the registration page.");
        }
      }
      const response = await fetch("/api/quadclash100-registration/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
        cache: "no-store",
        signal: controller.signal,
      });
      const result: unknown = await response.json();
      const data = typeof result === "object" && result !== null ? Object.fromEntries(Object.entries(result)) : {};
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Unable to load your registration.");
      }
      if (!isRegistration(data.registration)) {
        throw new Error("The registration summary could not be read. Please try again.");
      }
      return { registration: data.registration, usingContact: !token };
    }

    loadSummary()
      .then((result) => {
        if (controller.signal.aborted) return;
        setRegistration(result.registration);
        setUsingContact(result.usingContact);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Unable to load your registration.");
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen site-page-surface px-4 py-8 text-slate-950 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/tournaments/quadclash100/registration"
          className="inline-flex items-center gap-2 rounded-full border border-fuchsia-200 bg-white px-4 py-2 text-sm font-bold text-fuchsia-800 shadow-sm transition hover:border-fuchsia-400 hover:bg-fuchsia-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-700"
        >
          <span aria-hidden="true">←</span> Back to QuadClash 100 Registration
        </Link>
        <section className="mt-5 overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-xl shadow-indigo-950/10">
          {error ? (
            <div className="p-5 sm:p-8">
              <h1 className="text-2xl font-black text-slate-950">Summary unavailable</h1>
              <RegistrationError message={error} />
            </div>
          ) : !registration ? (
            <p role="status" className="p-5 text-sm font-semibold text-slate-600 sm:p-8">Loading your registration…</p>
          ) : (
            <>
              <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-fuchsia-950 px-5 pb-10 pt-6 text-white sm:px-8 sm:pb-12 sm:pt-8">
                <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 size-48 rounded-full bg-fuchsia-500/25 blur-3xl" />
                <div className="relative flex items-center justify-between gap-3 sm:gap-6">
                  <div className="min-w-0">
                    <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-emerald-200 sm:text-xs">
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-300" />
                      Registration Complete
                    </p>
                    <h1 className="mt-3 break-words text-2xl font-black tracking-tight sm:text-3xl">
                      {registration.first_name}, you’re {usingContact ? "already registered" : "registered"}!
                    </h1>
                  </div>
                  <TournamentLogo tournament="quadclash100" className="h-14 w-14 sm:h-20 sm:w-20" />
                </div>
              </div>

              <div className="px-4 pb-5 sm:px-8 sm:pb-8">
                <div className="relative -mt-5 flex items-center gap-4 rounded-2xl border border-slate-100 bg-white p-3 shadow-lg shadow-indigo-950/10 sm:-mt-6 sm:p-4">
                  <Image
                    src={registration.photo_url}
                    alt="Registered player photo"
                    width={80}
                    height={80}
                    unoptimized
                    referrerPolicy="no-referrer"
                    className="size-16 shrink-0 rounded-xl object-cover sm:size-20"
                  />
                  <div className="min-w-0">
                    <p className="break-words text-lg font-black text-slate-950">{registration.first_name} {registration.last_name}</p>
                    <p className="mt-1 inline-block rounded-full bg-fuchsia-50 px-2.5 py-1 text-xs font-bold text-fuchsia-800">{registration.role}</p>
                  </div>
                </div>

                <h2 className="mt-6 text-xs font-black uppercase tracking-[0.14em] text-slate-500">Registration Details</h2>
                <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3">
                  {[
                    ["WhatsApp number", registration.phone_number],
                    ["ITS ID", registration.its_id],
                    ["Age", String(registration.age)],
                    ["Season 1 team", registration.season1_team],
                    ["Batting style", registration.batting_style],
                    ["Bowling style", registration.bowling_style],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 rounded-2xl border border-slate-100 bg-gradient-to-br from-slate-50 to-white p-3 sm:p-4">
                      <dt className="text-xs font-bold text-slate-500">{label}</dt>
                      <dd className="mt-1 break-words text-sm font-extrabold text-slate-900">{value}</dd>
                    </div>
                  ))}
                </dl>

                <p className="mt-5 rounded-2xl border border-fuchsia-100 bg-fuchsia-50/60 px-4 py-3 text-sm leading-6 text-slate-700">
                  For any changes, please contact the Quad Clash organizers.
                </p>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
