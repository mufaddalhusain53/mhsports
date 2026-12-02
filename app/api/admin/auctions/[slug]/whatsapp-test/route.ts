import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { saleTestConfig } from "@/lib/whatsapp/sale-test";

type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Context) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }
  const { slug } = await params;
  const config = saleTestConfig();
  const { data: tournament, error: tournamentError } = await supabaseAdmin.from("auction_tournaments")
      .select("id,whatsapp_notifications_enabled,whatsapp_phone_number_id,whatsapp_template_name").eq("slug", slug).maybeSingle();
  if (tournamentError) return NextResponse.json({ error: "Unable to load the tournament." }, { status: 500 });
  if (!tournament) return NextResponse.json({ error: "Auction tournament not found." }, { status: 404 });

  const { data, error } = await supabaseAdmin.from("auction_whatsapp_sale_tests")
    .select("id,player_id,status,created_at").eq("tournament_id", tournament.id)
    .order("created_at", { ascending: false }).limit(1000);
  if (error) return NextResponse.json({ error: "Unable to load WhatsApp sale tests. Check that the test migration is applied." }, { status: 500 });
  const latest = new Map<string, NonNullable<typeof data>[number]>();
  for (const row of data ?? []) if (!latest.has(row.player_id)) latest.set(row.player_id, row);
  return NextResponse.json({
    enabled: tournament.whatsapp_notifications_enabled === true,
    configurationError: !tournament.whatsapp_notifications_enabled ? null
      : "error" in config ? config.error
      : !tournament.whatsapp_phone_number_id || !tournament.whatsapp_template_name ? "Enter the Phone Number ID and template name in Overview."
      : null,
    tests: Array.from(latest.values()),
  }, { headers: { "Cache-Control": "no-store" } });
}
