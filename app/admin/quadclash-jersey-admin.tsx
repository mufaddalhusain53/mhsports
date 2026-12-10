"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { countJerseyTeams } from "@/lib/jersey-options";
import { useVisibleRefresh } from "./use-visible-refresh";

type JerseyRequest = {
  id: string; player_name: string; jersey_name: string; phone_number: string | null; team: string; jersey_size: string;
  jersey_option: string; amount: number; payment_status: "not_collected" | "free" | "pending" | "paid";
  payment_provider: "manual_qr" | "cashfree_order" | "cashfree_link" | null; created_at: string;
};

const paymentLabels: Record<JerseyRequest["payment_status"], string> = {
  not_collected: "Not collected online",
  free: "Free",
  pending: "Payment pending",
  paid: "Paid",
};

const teamColors = ["#ea580c", "#2563eb", "#16a34a", "#9333ea", "#ca8a04", "#0891b2"];

async function fetchJerseyRequests(): Promise<{ enabled: boolean; requests: JerseyRequest[] }> {
  const response = await fetch("/api/admin/quadclash100-jersey", { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not load jersey requests.");
  return data;
}

export default function QuadClashJerseyAdmin({ readOnly }: { readOnly: boolean }) {
  const [rows, setRows] = useState<JerseyRequest[]>([]);
  const [status, setStatus] = useState("Loading jersey requests...");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [confirmation, setConfirmation] = useState<{ action: "payment" | "delete"; row: JerseyRequest } | null>(null);
  const [expandedRows, setExpandedRows] = useState<string[]>([]);
  const confirmationDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    fetchJerseyRequests().then((data) => {
      if (active) { setRows(data.requests); setEnabled(data.enabled); setStatus(""); }
    }).catch((error: unknown) => { if (active) setStatus(error instanceof Error ? error.message : "Could not load jersey requests."); })
      .finally(() => { if (active) setRefreshing(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const dialog = confirmationDialogRef.current;
    if (confirmation && dialog && !dialog.open) dialog.showModal();
  }, [confirmation]);

  function closeConfirmationDialog() {
    if (confirmationDialogRef.current?.open) confirmationDialogRef.current.close();
    setConfirmation(null);
  }

  async function refreshRequests(announce = true) {
    setRefreshing(true);
    setStatus("");
    try {
      const data = await fetchJerseyRequests();
      setRows(data.requests);
      setEnabled(data.enabled);
      setStatus(announce ? "Jersey requests refreshed." : "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load jersey requests.");
    } finally { setRefreshing(false); }
  }

  useVisibleRefresh(
    () => { void refreshRequests(false); },
    refreshing || busy || confirming !== null || deleting !== null || confirmation !== null
  );

  async function updateFormStatus(nextEnabled: boolean) {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/quadclash100-jersey", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setEnabled(data.enabled);
      setStatus(data.enabled ? "Jersey form is now open." : "Jersey form is now closed to new requests.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not update jersey form status.");
    } finally { setBusy(false); }
  }

  async function confirmPayment(row: JerseyRequest) {
    setConfirming(row.id);
    setStatus("");
    try {
      const response = await fetch("/api/admin/quadclash100-jersey", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm_payment", id: row.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, payment_status: "paid" } : item));
      setStatus("Payment marked as verified.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not confirm payment.");
    } finally { setConfirming(null); }
  }

  async function deleteRequest(row: JerseyRequest) {
    setDeleting(row.id);
    setStatus("");
    try {
      const response = await fetch("/api/admin/quadclash100-jersey", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRows((current) => current.filter((item) => item.id !== row.id));
      setStatus("Jersey request deleted.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not delete jersey request.");
    } finally { setDeleting(null); }
  }

  function download() {
    const data = rows.map((row) => ({
      "Request reference": row.id,
      "Player Name": row.player_name, "Name on Jersey": row.jersey_name, "Mobile Number": row.phone_number,
      Team: row.team, Size: row.jersey_size, Option: row.jersey_option, "Amount (INR)": row.amount,
      Status: paymentLabels[row.payment_status], Submitted: new Date(row.created_at).toLocaleString("en-IN"),
    }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data), "Jersey Requests");
    XLSX.writeFile(book, `QC100_Jersey_Requests_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const teamCounts = countJerseyTeams(rows).map((item, index) => ({ ...item, color: teamColors[index % teamColors.length] }));
  const segments = teamCounts.filter(({ count }) => count > 0).map(({ count, color }, index, teams) => {
    const start = teams.slice(0, index).reduce((total, team) => total + team.count, 0) / rows.length * 100;
    const end = start + count / rows.length * 100;
    return `${color} ${start}%, ${color} ${end}%`;
  });

  return <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-700">Jersey control</p>
        <h3 className="mt-2 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Jersey Requests</h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{readOnly ? "View jersey requests and their payment statuses." : "Check the WhatsApp screenshot and verify receipt and amount before marking a QR payment as paid."}</p>
      </div>
      {!readOnly && <button type="button" disabled={enabled === null || busy || refreshing} aria-pressed={enabled === true} onClick={() => void updateFormStatus(!enabled)} className={`rounded-xl px-5 py-3 text-sm font-black text-white shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:cursor-not-allowed disabled:opacity-50 ${enabled ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"}`}>
        {busy ? "Saving..." : enabled ? "Disable Jersey Form" : "Enable Jersey Form"}
      </button>}
    </div>
    {enabled !== null && <div className={`flex items-center gap-2 rounded-xl border px-4 py-3.5 text-sm font-bold ${enabled ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${enabled ? "bg-emerald-500" : "bg-slate-400"}`} />
      Jersey form status: {enabled ? "Open to players" : "Closed"}
    </div>}
    {status && <p role="status" className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{status}</p>}
    <div className="flex flex-col justify-between gap-4 border-t border-slate-100 pt-6 sm:flex-row sm:items-center">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-700">Jersey orders</p>
        <h4 className="mt-2 text-lg font-black tracking-tight text-slate-900 sm:text-xl">Submitted requests</h4>
        <p className="mt-1 text-sm text-slate-500">{enabled === null ? refreshing ? "Loading requests…" : "Request count unavailable" : `${rows.length} ${rows.length === 1 ? "request" : "requests"}`}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!rows.length || refreshing} onClick={download} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">Export Excel</button>
        <button type="button" disabled={refreshing || busy || confirming !== null || deleting !== null} onClick={() => void refreshRequests()} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:border-orange-200 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600 disabled:opacity-50">{refreshing ? "Loading…" : "Refresh list"}</button>
      </div>
    </div>
    {enabled !== null && <section aria-labelledby="team-chart-title" className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:p-6">
      <h4 id="team-chart-title" className="text-lg font-black tracking-tight text-slate-900">Jersey Requests by Team</h4>
      <p className="mt-1 text-sm leading-6 text-slate-600">Includes all submissions, including pending payments. Each submission is counted once.</p>
      <div className="mt-5 flex flex-wrap items-center gap-6 sm:gap-8">
        <div role="img" aria-label={rows.length ? `Team distribution: ${teamCounts.map(({ team, count }) => `${team}: ${count}`).join(", ")}` : "No jersey requests yet"} className="grid h-40 w-40 shrink-0 place-items-center rounded-full border border-white shadow-sm" style={{ background: segments.length ? `conic-gradient(${segments.join(", ")})` : "#e2e8f0" }}>
          <span aria-hidden="true" className="grid h-24 w-24 place-content-center rounded-full bg-white text-center shadow-sm"><span className="text-2xl font-black text-slate-900">{rows.length}</span><span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Requests</span></span>
        </div>
        <div className="min-w-[220px] flex-1">
          <p className="mb-3 text-sm font-bold text-slate-700">Total requests: {rows.length}</p>
          <ul className="space-y-2">{teamCounts.map(({ team, count, color }) => <li key={team} className="flex items-center justify-between gap-4 text-sm">
            <span className="flex items-center gap-2 font-semibold text-slate-700"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />{team}</span>
            <strong className="text-slate-900">{count}</strong>
          </li>)}</ul>
        </div>
      </div>
    </section>}
    {enabled !== null && (rows.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm font-semibold text-slate-500">No jersey requests yet.</p> :
      <div role="region" aria-label="Jersey requests" tabIndex={0} className="overflow-x-auto rounded-xl border border-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">
        <table className="w-full table-fixed text-left text-[10px] sm:min-w-[1100px] sm:table-auto sm:text-sm">
          <thead className="bg-slate-100/80 text-slate-600"><tr>
            {[
              { label: "Reference", width: "w-[11%]" },
              { label: "Player", width: "w-[15%]" },
              { label: "Jersey name", hidden: true },
              { label: "Team", width: "w-[19%]" },
              { label: "Size", hidden: true },
              { label: "Option", width: "w-[16%]" },
              { label: "Amount", width: "w-[17%]" },
              { label: "Status", hidden: true },
              { label: "Submitted", hidden: true },
              { label: "Action", width: "w-[22%]", hiddenOnDesktop: readOnly },
            ].map(({ label, width, hidden, hiddenOnDesktop }) => <th key={label} className={`${hidden ? "hidden sm:table-cell" : ""} ${hiddenOnDesktop ? "sm:hidden" : ""} ${width ?? ""} px-0.5 py-3 font-bold [overflow-wrap:anywhere] sm:w-auto sm:px-4`}>
              {label === "Reference" ? <><span className="sm:hidden">URL</span><span className="hidden sm:inline">Reference</span></> : label}
            </th>)}
          </tr></thead>
          <tbody>{rows.map((row) => <Fragment key={row.id}><tr className="border-t border-slate-100 text-slate-700 hover:bg-slate-50">
            <td className="px-0.5 py-3 sm:px-4">
              <a href={`/tournaments/quadclash100/jerseyform?request=${encodeURIComponent(row.id)}`} target="_blank" rel="noopener noreferrer" aria-label={`Payment URL for ${row.player_name}`} className="font-bold text-orange-700 underline hover:text-orange-900"><span className="sm:hidden">URL</span><span className="hidden sm:inline">Payment URL</span></a>
            </td>
            {[
              { value: row.player_name },
              { value: row.jersey_name, hidden: true },
              { value: row.team },
              { value: row.jersey_size, hidden: true },
              { value: row.jersey_option },
              { value: `₹${row.amount}` },
              { value: paymentLabels[row.payment_status], hidden: true },
              { value: new Date(row.created_at).toLocaleString("en-IN"), hidden: true },
            ].map(({ value, hidden }, i) => <td className={`${hidden ? "hidden sm:table-cell" : ""} px-0.5 py-3 [overflow-wrap:anywhere] sm:px-4`} key={i}>{value}</td>)}
            <td className={`${readOnly ? "sm:hidden" : ""} px-0.5 py-3 sm:px-4`}><div className="grid grid-cols-2 gap-0.5 sm:flex sm:gap-2">
              {!readOnly && row.payment_status === "pending" && row.payment_provider === "manual_qr" && <button type="button" aria-label={`${confirming === row.id ? "Saving payment" : "Mark paid"} for ${row.player_name}`} title="Mark paid" disabled={confirming !== null || deleting !== null || refreshing} onClick={() => setConfirmation({ action: "payment", row })} className="grid h-7 place-items-center rounded-lg bg-emerald-100 font-bold text-emerald-700 hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50 sm:h-9 sm:w-9">
                <span aria-hidden="true" className="text-base">{confirming === row.id ? "…" : "₹"}</span>
              </button>}
              <button type="button" aria-label={`${expandedRows.includes(row.id) ? "Collapse" : "Expand"} details for ${row.player_name}`} aria-expanded={expandedRows.includes(row.id)} aria-controls={`jersey-details-${row.id}`} onClick={() => setExpandedRows((current) => current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id])} className="grid h-7 place-items-center rounded-lg border border-orange-200 bg-white text-lg font-bold leading-none text-orange-700 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 sm:hidden">
                <span aria-hidden="true">{expandedRows.includes(row.id) ? "−" : "+"}</span>
              </button>
              {!readOnly && <button type="button" aria-label={`${deleting === row.id ? "Deleting" : "Delete"} request for ${row.player_name}`} title="Delete" disabled={confirming !== null || deleting !== null || refreshing} onClick={() => setConfirmation({ action: "delete", row })} className="grid h-7 place-items-center rounded-lg bg-red-100 font-bold text-red-700 hover:bg-red-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50 sm:h-9 sm:w-9">
                {deleting === row.id ? <span aria-hidden="true" className="text-base">…</span> : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>}
              </button>}
            </div></td>
          </tr><tr id={`jersey-details-${row.id}`} className={`${expandedRows.includes(row.id) ? "" : "hidden"} sm:hidden`}><td colSpan={6} className="px-2 pb-2">
            <div className="rounded-lg bg-slate-50 text-xs text-slate-700">
              <dl className="grid grid-cols-2 gap-2 p-2">
                {[
                  ["Jersey name", row.jersey_name || "Not provided"],
                  ["Size", row.jersey_size],
                  ["Status", paymentLabels[row.payment_status]],
                  ["Submitted", new Date(row.created_at).toLocaleString("en-IN")],
                ].map(([label, value]) => <div key={label} className="min-w-0">
                  <dt className="font-semibold text-slate-500">{label}</dt>
                  <dd className="break-words font-bold text-slate-900">{value}</dd>
                </div>)}
              </dl>
            </div>
          </td></tr></Fragment>)}</tbody>
        </table>
      </div>
    )}
    <dialog
      ref={confirmationDialogRef}
      aria-labelledby="confirm-jersey-action-title"
      aria-describedby="confirm-jersey-action-description"
      onCancel={(event) => {
        event.preventDefault();
        closeConfirmationDialog();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60"
    >
      {confirmation && <div className="p-6 sm:p-7">
        <div aria-hidden="true" className={`grid size-12 place-items-center rounded-2xl text-xl font-black ${confirmation.action === "delete" ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>{confirmation.action === "delete" ? "!" : "₹"}</div>
        <h2 id="confirm-jersey-action-title" className="mt-4 text-xl font-black tracking-tight">{confirmation.action === "delete" ? "Delete Jersey Request" : "Confirm Payment"}</h2>
        <p id="confirm-jersey-action-description" className="mt-2 text-sm leading-6 text-slate-600">
          {confirmation.action === "delete"
            ? "Permanently delete this jersey request? This cannot be undone and will not cancel or refund a payment."
            : "Have you verified receipt of this payment? Only confirm after checking the payment screenshot and amount."}
        </p>
        <dl className="mt-5 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="flex justify-between gap-4"><dt className="font-semibold text-slate-500">Player</dt><dd className="min-w-0 break-words text-right font-bold text-slate-900">{confirmation.row.player_name}</dd></div>
          <div className="flex justify-between gap-4"><dt className="font-semibold text-slate-500">Amount</dt><dd className="font-black text-emerald-700">₹{confirmation.row.amount}</dd></div>
          <div><dt className="font-semibold text-slate-500">Request reference</dt><dd className="mt-1 break-all font-semibold text-slate-800">{confirmation.row.id}</dd></div>
        </dl>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" autoFocus onClick={closeConfirmationDialog} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">Cancel</button>
          <button type="button" onClick={() => {
            const { action, row } = confirmation;
            closeConfirmationDialog();
            if (action === "delete") void deleteRequest(row);
            else void confirmPayment(row);
          }} className={`rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${confirmation.action === "delete" ? "bg-red-700 hover:bg-red-800 focus-visible:outline-red-700" : "bg-emerald-700 hover:bg-emerald-800 focus-visible:outline-emerald-700"}`}>{confirmation.action === "delete" ? "Delete Request" : "Confirm Payment"}</button>
        </div>
      </div>}
    </dialog>
  </section>;
}
