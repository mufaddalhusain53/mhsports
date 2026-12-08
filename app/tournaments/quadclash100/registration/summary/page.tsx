import type { Metadata } from "next";
import RegistrationSummary from "./registration-summary";

export const metadata: Metadata = {
  title: "Registration summary",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RegistrationSummaryPage() {
  return <RegistrationSummary />;
}
