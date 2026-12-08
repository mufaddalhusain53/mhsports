import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Check your contact details." }, { status: 400, headers });
  }
  const data = typeof body === "object" && body !== null
    ? Object.fromEntries(Object.entries(body))
    : {};
  if (
    typeof data.phone_number !== "string" ||
    !/^[0-9]{10}$/.test(data.phone_number) ||
    typeof data.its_id !== "string" ||
    !/^[0-9]{8}$/.test(data.its_id)
  ) {
    return NextResponse.json({ error: "Check your contact details." }, { status: 400, headers });
  }

  const { data: settings, error: settingsError } = await supabaseAdmin
    .from("qc100_registration_settings")
    .select("enabled")
    .eq("id", 1)
    .single();
  if (settingsError) {
    return NextResponse.json({ error: "Registration is temporarily unavailable." }, { status: 500, headers });
  }
  if (!settings.enabled) {
    return NextResponse.json({ error: "Player registration is currently closed." }, { status: 403, headers });
  }

  const { data: existingPlayer, error } = await supabaseAdmin
    .from("qc100_player_registrations")
    .select("id")
    .eq("phone_number", `+91${data.phone_number}`)
    .eq("its_id", data.its_id)
    .limit(1)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: "Unable to check registration. Please try again." }, { status: 500, headers });
  }
  return NextResponse.json({ registered: Boolean(existingPlayer) }, { headers });
}
