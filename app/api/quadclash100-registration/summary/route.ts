import { NextResponse } from "next/server";
import {
  hashRegistrationSummaryToken,
  isRegistrationSummaryToken,
} from "@/lib/quadclash-registration-summary";
import { supabaseAdmin } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid summary link." }, { status: 400, headers });
  }

  const input = typeof body === "object" && body !== null
    ? Object.fromEntries(Object.entries(body))
    : {};
  const token = input.token;
  const phone = input.phone_number;
  const itsId = input.its_id;
  const usingToken = isRegistrationSummaryToken(token);
  const usingContact =
    typeof phone === "string" && /^[0-9]{10}$/.test(phone) &&
    typeof itsId === "string" && /^[0-9]{8}$/.test(itsId);
  if (!usingToken && !usingContact) {
    return NextResponse.json({ error: "Invalid summary details." }, { status: 400, headers });
  }

  let query = supabaseAdmin
    .from("qc100_player_registrations")
    .select("first_name, last_name, phone_number, age, its_id, season1_team, role, batting_style, bowling_style, photo_url");
  query = usingToken
    ? query.eq("summary_token_hash", hashRegistrationSummaryToken(token))
    : query.eq("phone_number", `+91${phone}`).eq("its_id", itsId);
  const { data, error } = await query.limit(1).maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Unable to load your registration. Please try again." },
      { status: 500, headers }
    );
  }
  if (!data) {
    return NextResponse.json({ error: "This registration could not be found." }, { status: 404, headers });
  }
  return NextResponse.json({ registration: data }, { headers });
}
