import type { Metadata } from "next";
import Link from "next/link";
import PolicyPage from "../PolicyPage";

export const metadata: Metadata = {
  title: "Privacy policy | Beyond Auctions",
  description: "How Beyond Auctions handles information used for tournament auctions.",
};

export default function PrivacyPage() {
  return <PolicyPage title="Privacy policy">
    <section>
      <h2 className="text-xl font-black text-slate-950">About this policy</h2>
      <p className="mt-3">This policy covers the Beyond Auctions service. It explains how information provided for tournament auctions is used and how to contact us about it.</p>
    </section>
    <section>
      <h2 className="text-xl font-black text-slate-950">Information used</h2>
      <p className="mt-3">Tournament organizers provide player and team details to run an auction. Player details may include a name, player number, category, playing information and a photo or photo link. Organizers may also provide a player&apos;s WhatsApp number and record their consent for sale notifications; these details are stored separately from public player profiles. Auction records include bids, team assignments and points. Administrators may also supply the sender settings used to send WhatsApp messages.</p>
    </section>
    <section>
      <h2 className="text-xl font-black text-slate-950">How information is used and shared</h2>
      <p className="mt-3">We use auction information to operate the service and display live auctions, player profiles, teams and results. Names, player details, photos and results provided by organizers may be visible on public auction pages, projector views and streams. Anyone who can access a public page may copy or share its content.</p>
      <p className="mt-3">We use service providers including Supabase for data storage and Vercel for hosting. When a sold-player WhatsApp message is sent, the player&apos;s number is sent to Meta to deliver the message. Meta handles information under its own policies.</p>
    </section>
    <section>
      <h2 className="text-xl font-black text-slate-950">Retention and requests</h2>
      <p className="mt-3">Auction information may be retained for operating and maintaining tournament records and for applicable legal obligations. To ask about your information, request a correction or deletion, or raise a privacy concern, email <a className="font-bold text-orange-700 underline break-all" href="mailto:mufaddalhusainsports@gmail.com">mufaddalhusainsports@gmail.com</a>.</p>
      <p className="mt-3">See our <Link className="font-bold text-orange-700 underline" href="/auction/datadeletion">data deletion instructions</Link> for how to make a request.</p>
    </section>
  </PolicyPage>;
}
