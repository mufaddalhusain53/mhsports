"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { jerseyOptions, jerseySizes, jerseyTeams } from "@/lib/jersey-options";
import { beyondBoundariesWhatsAppUrl } from "@/lib/beyond-boundaries-contact";
import SelectField from "../registration-select";
import RegistrationError from "../registration/registration-error";
import TournamentLogo from "../../../components/TournamentLogo";

const fieldClass = "mt-2 h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 font-normal outline-none transition focus:border-fuchsia-500 focus:bg-white focus:ring-2 focus:ring-fuchsia-100";
const jerseyOptionValues = jerseyOptions.map((item) => item.value);
const jerseyOptionLabels = Object.fromEntries(jerseyOptions.map((item) => [item.value, `${item.value} — ₹${item.price}`]));
const jerseyUpiId = "mohsinboi@ybl";
const halfSleeveImage = "/quadclash100/jersey-half-sleeve.webp";
const fullSleeveImage = "/quadclash100/jersey-full-sleeve.webp";
const jerseyCharges = [
  { label: "Half Sleeves", price: "Included", images: [halfSleeveImage], detail: "Jersey will be provided." },
  { label: "Full Sleeves", price: "₹150", images: [fullSleeveImage] },
  { label: "Extra Half Sleeves", price: "₹500", images: [halfSleeveImage, halfSleeveImage] },
  { label: "Extra Full Sleeves", price: "₹650", images: [halfSleeveImage, fullSleeveImage] },
  { label: "2 Full Sleeves", price: "₹800", images: [fullSleeveImage, fullSleeveImage] },
];

type Payment = {
  status: "free" | "pending" | "paid" | "not_collected";
  amount: number;
  manual?: boolean;
  message?: string;
};

function PaymentQr() {
  const [copyStatus, setCopyStatus] = useState("");
  const copied = copyStatus === "UPI ID copied.";

  async function copyUpiId() {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(jerseyUpiId);
      setCopyStatus("UPI ID copied.");
    } catch {
      setCopyStatus("Unable to copy. Please select and copy the UPI ID.");
    }
  }

  return <>
    <Image src="/quadclash100/jersey-payment-qr.jpg?v=2" alt="PhonePe payment QR code" width={838} height={702} unoptimized className="h-auto w-full max-w-sm rounded-xl border border-slate-200 bg-white" />
    <div className="max-w-sm rounded-xl border border-fuchsia-100 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="select-all break-all text-sm font-bold text-slate-900">{jerseyUpiId}</span>
          <button type="button" aria-label={copied ? "UPI ID copied. Copy again" : "Copy UPI ID"} title={copied ? "Copied" : "Copy UPI ID"} onClick={() => void copyUpiId()} className={`grid size-10 shrink-0 place-items-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-700 ${copied ? "border-emerald-200 text-emerald-700" : "border-fuchsia-200 text-fuchsia-800 hover:bg-fuchsia-50"}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
              {copied ? <path d="m5 12 4 4L19 6" /> : <>
                <rect x="8" y="7" width="11" height="13" rx="2" />
                <path d="M16 7V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h1" />
              </>}
            </svg>
          </button>
        </div>
        <a href="/quadclash100/jersey-payment-qr.jpg?v=2" download aria-label="Download QR code" title="Download QR code" className="grid size-10 shrink-0 place-items-center rounded-lg border border-fuchsia-200 text-fuchsia-800 hover:bg-fuchsia-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-700">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
            <path d="M12 3v12m-4-4 4 4 4-4" />
            <path d="M5 17v3h14v-3" />
          </svg>
        </a>
      </div>
      <p role="status" className={copyStatus && !copied ? "mt-1 text-xs text-slate-600" : "sr-only"}>{copyStatus}</p>
    </div>
  </>;
}

export default function JerseyForm() {
  const submissionId = useRef<string | null>(null);
  const [option, setOption] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [formEnabled, setFormEnabled] = useState<boolean | null | undefined>(undefined);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [playerNameInvalid, setPlayerNameInvalid] = useState(false);

  async function loadPayment(id: string) {
    setBusy(true);
    setMessage("");
    setPayment(null);
    try {
      const response = await fetch(`/api/quadclash100-jersey/payment?request=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setPayment(data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not check the payment. Please try again.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/quadclash100-jersey", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (active) setFormEnabled(data.enabled);
      })
      .catch((error: unknown) => {
        if (active) {
          setFormEnabled(null);
          setMessage(error instanceof Error ? error.message : "Could not check the jersey form status.");
        }
      })
      .finally(() => {
        const id = new URL(window.location.href).searchParams.get("request");
        if (active && id) {
          setRequestId(id);
          void loadPayment(id);
        }
      });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = submissionId.current ?? crypto.randomUUID();
    submissionId.current = id;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/quadclash100-jersey", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, player_name: form.get("player_name"), jersey_name: form.get("jersey_name"), team: form.get("team"), jersey_size: form.get("jersey_size"), jersey_option: form.get("jersey_option") }),
      });
      const result = await response.json();
      if (response.status === 403) {
        setFormEnabled(false);
        setMessage(result.error);
        return;
      }
      if (!response.ok) throw new Error(result.error);
      submissionId.current = null;
      setRequestId(id);
      const url = new URL(window.location.href);
      url.searchParams.set("request", id);
      window.history.replaceState(null, "", url);
      setPayment({ status: result.status, amount: result.amount, manual: result.amount > 0 });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit the form. Please try again.");
    } finally { setBusy(false); }
  }

  if (formEnabled === undefined && !requestId) {
    return <section role="status" aria-label="Loading jersey form" className="mt-6 flex flex-col items-center gap-5 rounded-3xl border border-fuchsia-100 bg-white p-8 shadow-lg shadow-slate-900/5">
      <TournamentLogo tournament="quadclash100" className="h-20 w-20" />
      <div aria-hidden="true" className="h-2 w-40 overflow-hidden rounded-full bg-fuchsia-100">
        <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-indigo-700 to-fuchsia-600 motion-safe:animate-pulse" />
      </div>
    </section>;
  }

  if (formEnabled !== true && !requestId) {
    return <section className="mt-6 rounded-3xl border border-fuchsia-100 bg-white p-5 shadow-lg shadow-slate-900/5 sm:p-8">
      <p className="mb-2 text-xs font-black uppercase tracking-widest text-fuchsia-700">Jersey registration</p>
      <h2 className="text-xl font-black text-slate-900">{formEnabled === false ? "Jersey form closed" : "Jersey form unavailable"}</h2>
      <p className="mt-3 text-slate-600">{formEnabled === false ? "New jersey requests are currently closed." : message || "Could not check the jersey form status."}</p>
    </section>;
  }

  const selected = jerseyOptions.find((item) => item.value === option);
  return <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 sm:p-8">
    <p className="text-xs font-black uppercase tracking-widest text-fuchsia-700">Season 2 kit</p>
    <h2 className="mt-1 text-2xl font-black">Jersey Charge Details</h2>
    <ul className="mt-4 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
      {jerseyCharges.map((charge) => (
        <li key={charge.label} className="flex h-[88px] min-w-0 items-center gap-1 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-2 text-left shadow-sm first:col-span-2 first:w-1/2 first:justify-self-center sm:h-auto sm:gap-4 sm:p-3 lg:flex-col lg:gap-2 lg:text-center lg:first:col-span-1 lg:first:w-full">
          <div className={`flex w-full shrink-0 items-center overflow-hidden rounded-xl border border-slate-100 bg-white p-1 ${charge.images.length > 1 ? "max-w-12 sm:max-w-28" : "max-w-10 sm:max-w-[90px]"}`}>
            {charge.images.map((image, index) => (
              <Image key={index} src={image} alt="" width={80} height={84} className="h-[42px] min-w-0 flex-1 object-contain sm:h-[84px]" />
            ))}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-slate-900 sm:text-sm">{charge.label}</p>
            <p className="mt-1 text-sm font-black text-fuchsia-700 sm:text-base">{charge.price}</p>
            {charge.detail && <p className="sr-only mt-1 text-xs leading-5 text-slate-600 sm:not-sr-only">{charge.detail}</p>}
          </div>
        </li>
      ))}
    </ul>
    {requestId && <div className="mt-5 space-y-3 rounded-2xl border border-fuchsia-100 bg-fuchsia-50 p-4" aria-live="polite">
      {payment?.status === "free" && <p className="font-bold text-emerald-700">Jersey details submitted successfully. No payment is required.</p>}
      {payment?.status === "paid" && <p className="font-bold text-emerald-700">Payment confirmed. Your jersey request is complete.</p>}
      {payment?.status === "not_collected" && <p className="font-bold text-slate-700">This earlier request did not collect payment online.</p>}
      {payment?.status === "pending" && <p className="font-bold text-slate-800">Payment pending: ₹{payment.amount}. Your request is not yet confirmed.</p>}
      {payment?.message && <p className="text-sm text-slate-700">{payment.message}</p>}
      {payment?.status === "pending" && payment.manual && <div className="space-y-3">
        <p className="text-sm text-slate-700">Pay exactly ₹{payment.amount} using the QR code or UPI ID. Then send the payment screenshot and the request reference below on WhatsApp.</p>
        <PaymentQr />
        <p className="break-all text-sm text-slate-700">Request reference: <strong>{requestId}</strong></p>
        <a href={beyondBoundariesWhatsAppUrl("Hi,\nI have made payment towards the jersey modification, please approve my request.")} target="_blank" rel="noopener noreferrer" aria-label="Payment Confirmation via WhatsApp" className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 font-black text-white hover:bg-emerald-700">
          Payment Confirmation
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0">
            <path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.5L3.5 20.5l1.4-4.3A8.5 8.5 0 1 1 20.5 11.6Z" />
            <path d="M8.2 7.9c-.4.4-.5 1-.2 1.8 1 2.7 3.2 4.9 5.9 5.9.8.3 1.4.2 1.8-.2l.8-.9-2-1.3-.9.8a9 9 0 0 1-3.8-3.8l.8-.9-1.3-2-1.1.6Z" />
          </svg>
        </a>
        <p className="text-sm text-slate-700">The organizer will verify the payment and update your request.</p>
      </div>}
      {(!payment || payment.status === "pending") && <>
        <p className="text-sm text-slate-600">Save this page link to return and check your payment. Do not submit a second request.</p>
        <button type="button" disabled={busy} onClick={() => void loadPayment(requestId)} className="rounded-xl border border-fuchsia-500 px-4 py-2 text-sm font-bold text-fuchsia-800 disabled:opacity-50">{busy ? "Checking..." : "Check payment status"}</button>
      </>}
      {payment && payment.status !== "pending" && formEnabled === true && <button type="button" onClick={() => {
        const url = new URL(window.location.href);
        url.searchParams.delete("request");
        window.history.replaceState(null, "", url);
        setRequestId(null);
        setPayment(null);
        setOption("");
      }} className="block rounded-xl border border-fuchsia-500 px-4 py-2 text-sm font-bold text-fuchsia-800">Submit another request</button>}
    </div>}
    {message && <p role="alert" className="mt-4 text-sm font-semibold text-red-700">{message}</p>}
    <form key={requestId ?? "new"} onSubmit={submit} className="mt-6 space-y-5">
      <fieldset disabled={busy || !!requestId || formEnabled !== true} className="space-y-3 disabled:opacity-60 sm:space-y-5">
      <div className="border-t border-slate-100 pt-6">
        <h3 className="text-xl font-black text-slate-900">Your jersey details</h3>
      </div>
      <div className="grid gap-3 sm:gap-5">
        <div className="grid grid-cols-2 gap-2 sm:gap-5">
          <label className="block text-sm font-bold text-slate-700">
            <span className="flex h-7 items-center gap-1">Player Name <span aria-hidden="true" className="text-red-500">*</span></span>
            <input
              name="player_name"
              required
              maxLength={100}
              aria-invalid={playerNameInvalid || undefined}
              aria-describedby={playerNameInvalid ? "jersey-player-name-error" : undefined}
              onChange={(event) => {
                event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : "Please enter your player name.");
                setPlayerNameInvalid(false);
              }}
              onInvalid={(event) => {
                event.preventDefault();
                setPlayerNameInvalid(true);
                if (event.currentTarget.form?.querySelector("input:invalid, select:invalid, textarea:invalid") === event.currentTarget) {
                  event.currentTarget.focus();
                }
              }}
              className={`${fieldClass} aria-[invalid=true]:border-red-400`}
            />
            <RegistrationError id="jersey-player-name-error" message={playerNameInvalid ? "Please enter your player name." : undefined} />
          </label>
          <div className="[&_label]:mb-2 [&_label]:gap-1 [&_label]:text-[11px] [&_label]:tracking-normal [&_label>span:first-child]:size-5 sm:[&_label]:gap-2 sm:[&_label]:text-[13px] sm:[&_label]:tracking-wide sm:[&_label>span:first-child]:size-7">
            <SelectField label="Selected Team" name="team" options={jerseyTeams} icon="🏏" placeholder="Select Team" nativeRequired gridClassName="" onValueChange={() => {}} />
          </div>
        </div>
        <label className="block text-sm font-bold text-slate-700">Name on Jersey <span className="font-normal text-slate-500">(Optional)</span><input name="jersey_name" maxLength={100} className={fieldClass} /></label>
        <div className="grid grid-cols-2 gap-2 sm:gap-5 [&_label]:min-h-7 [&_label]:gap-1 [&_label]:text-[11px] [&_label]:tracking-normal [&_label>span:first-child]:size-5 sm:[&_label]:min-h-0 sm:[&_label]:gap-2 sm:[&_label]:text-[13px] sm:[&_label]:tracking-wide sm:[&_label>span:first-child]:size-7">
          <SelectField label="Jersey Size" name="jersey_size" options={jerseySizes} icon="👕" placeholder="Select Size" nativeRequired gridClassName="" onValueChange={() => {}} />
          <SelectField label="Jersey Choice" name="jersey_option" options={jerseyOptionValues} icon="✨" placeholder="Select Jersey Option" nativeRequired gridClassName="" getOptionLabel={(value) => jerseyOptionLabels[value]} onValueChange={setOption} />
        </div>
      </div>
      {selected && <p className="rounded-xl border border-fuchsia-100 bg-fuchsia-50 p-4 font-bold text-fuchsia-900">Amount payable: ₹{selected.price}</p>}
      {selected && selected.price > 0 && !requestId && <div className="space-y-3">
        <p className="text-sm text-slate-700">Submit your jersey details first, then pay ₹{selected.price} using the QR code or UPI ID.</p>
        <PaymentQr />
      </div>}
      <button type="submit" disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-indigo-700 to-fuchsia-700 px-6 py-3.5 font-black text-white shadow-md transition hover:from-indigo-800 hover:to-fuchsia-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-700 disabled:opacity-50 sm:w-auto">{busy ? "Saving..." : "Submit Jersey Details"}</button>
      </fieldset>
    </form>
  </section>;
}
