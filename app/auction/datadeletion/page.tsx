import type { Metadata } from "next";
import Link from "next/link";
import PolicyPage from "../PolicyPage";

export const metadata: Metadata = {
  title: "Data deletion | Beyond Auctions",
  description: "How to request deletion of information held by Beyond Auctions.",
};

export default function DataDeletionPage() {
  return <PolicyPage title="Data deletion instructions">
    <section>
      <h2 className="text-xl font-black text-slate-950">Request deletion</h2>
      <p className="mt-3">To request deletion of your information held by Beyond Auctions, email <a className="font-bold text-orange-700 underline break-all" href="mailto:mufaddalhusainsports@gmail.com?subject=Beyond%20Auctions%20data%20deletion%20request">mufaddalhusainsports@gmail.com</a> with the subject &ldquo;Beyond Auctions data deletion request&rdquo;.</p>
      <p className="mt-3">Include your name, the tournament name and, if known, your player number. Tell us which information you want deleted. Please do not send identity documents, passwords or verification codes in your initial email.</p>
    </section>
    <section>
      <h2 className="text-xl font-black text-slate-950">What happens next</h2>
      <p className="mt-3">Our team will review your request and may ask for information needed to verify your identity or locate the relevant records. We will respond about the outcome and any information that must be retained for legal or other applicable reasons. Requests are handled manually; submitting an email does not automatically delete data.</p>
      <p className="mt-3">Auction details and photos may already have been viewed, copied or shared by others, including on streams. We cannot remove copies held by third parties. For information held by a tournament organizer or another service, you may also need to contact them directly.</p>
    </section>
    <p>Read the <Link className="font-bold text-orange-700 underline" href="/auction/privacy">privacy policy</Link> for more information about the service.</p>
  </PolicyPage>;
}
