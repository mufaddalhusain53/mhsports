import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

type PlayerImport = {
  player_number: number;
  full_name: string;
  category: string;
  role?: string | null;
  age?: number | null;
  batting_style?: string | null;
  bowling_style?: string | null;
  previous_team?: string | null;
  photo_url?: string | null;
  whatsapp_number: string | null;
  player_consent: boolean | null;
  phone_provided: boolean;
  consent_provided: boolean;
};
type Context = { params: Promise<{ slug: string }> };

function validOptionalUrl(value: string | null | undefined) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET(request: Request, { params }: Context) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }
  const { slug } = await params;
  const playerId = new URL(request.url).searchParams.get("playerId");
  if (!playerId) return NextResponse.json({ error: "Choose a valid player." }, { status: 400 });
  const { data: tournament, error: tournamentError } = await supabaseAdmin
    .from("auction_tournaments").select("id").eq("slug", slug).maybeSingle();
  if (tournamentError) return NextResponse.json({ error: "Unable to load the tournament." }, { status: 500 });
  if (!tournament) return NextResponse.json({ error: "Auction tournament not found." }, { status: 404 });
  const { data: player, error: playerError } = await supabaseAdmin.from("auction_players")
    .select("id").eq("id", playerId).eq("tournament_id", tournament.id).maybeSingle();
  if (playerError) return NextResponse.json({ error: "Unable to load the player." }, { status: 500 });
  if (!player) return NextResponse.json({ error: "Player not found in this tournament." }, { status: 404 });
  const { data: contact, error: contactError } = await supabaseAdmin.from("auction_player_contacts")
    .select("whatsapp_number").eq("player_id", playerId).maybeSingle();
  if (contactError) return NextResponse.json({ error: "Unable to load the player's mobile number." }, { status: 500 });
  return NextResponse.json({ whatsapp_number: contact?.whatsapp_number ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, { params }: Context) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }
  const { slug } = await params;
  let body: { players?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "A player list is required." }, { status: 400 });
  }
  if (!Array.isArray(body.players) || body.players.length < 1 || body.players.length > 2000) {
    return NextResponse.json({ error: "Import between 1 and 2,000 players at a time." }, { status: 400 });
  }

  const players: PlayerImport[] = [];
  const numbers = new Set<number>();
  for (const raw of body.players) {
    if (!raw || typeof raw !== "object") {
      return NextResponse.json({ error: "The spreadsheet contains an invalid player row." }, { status: 400 });
    }
    const row = raw as Record<string, unknown>;
    const number = Number(row.player_number);
    const name = typeof row.full_name === "string" ? row.full_name.trim() : "";
    const category = typeof row.category === "string" ? row.category.trim() : "";
    const role = typeof row.role === "string" ? row.role.trim() : "";
    const ageValue = row.age === null || row.age === undefined || row.age === "" ? null : Number(row.age);
    const battingStyle = typeof row.batting_style === "string" ? row.batting_style.trim() : "";
    const bowlingStyle = typeof row.bowling_style === "string" ? row.bowling_style.trim() : "";
    const previousTeam = typeof row.previous_team === "string" ? row.previous_team.trim() : "";
    const photoUrl = typeof row.photo_url === "string" ? row.photo_url.trim() : "";
    const phoneProvided = Object.hasOwn(row, "whatsapp_number");
    const consentProvided = Object.hasOwn(row, "player_consent");
    const phone = typeof row.whatsapp_number === "string" ? row.whatsapp_number.trim() : "";
    const consent = typeof row.player_consent === "boolean" ? String(row.player_consent)
      : typeof row.player_consent === "string" ? row.player_consent.trim().toLowerCase() : "";
    if ((phoneProvided && typeof row.whatsapp_number !== "string") ||
        (phone && !/^\+[1-9]\d{6,14}$/.test(phone))) {
      return NextResponse.json({ error: `Player ${number}: enter WhatsAppNumber with a + and country code, or leave it blank.` }, { status: 400 });
    }
    if ((consentProvided && typeof row.player_consent !== "string" && typeof row.player_consent !== "boolean") ||
        !["", "yes", "no", "true", "false", "1", "0"].includes(consent)) {
      return NextResponse.json({ error: `Player ${number}: PlayerConsent must be Yes, No, or blank.` }, { status: 400 });
    }
    if (ageValue !== null && (!Number.isInteger(ageValue) || ageValue < 1 || ageValue > 100)) {
      return NextResponse.json({ error: `Player ${number}: age must be a whole number from 1 to 100, or blank.` }, { status: 400 });
    }
    if (!Number.isInteger(number) || number < 1 || !name || name.length > 160 || !category || category.length > 80 ||
        role.length > 100 || battingStyle.length > 100 || bowlingStyle.length > 100 || previousTeam.length > 120 ||
        !validOptionalUrl(photoUrl)) {
      return NextResponse.json({ error: "Each row needs a positive player number, name, category, and valid optional photo URL." }, { status: 400 });
    }
    if (numbers.has(number)) {
      return NextResponse.json({ error: `Player number ${number} appears more than once in the spreadsheet.` }, { status: 400 });
    }
    numbers.add(number);
    players.push({
      player_number: number, full_name: name, category, role: role || null, age: ageValue,
      batting_style: battingStyle || null, bowling_style: bowlingStyle || null,
      previous_team: previousTeam || null, photo_url: photoUrl || null,
      whatsapp_number: phone || null, player_consent: consent ? ["yes", "true", "1"].includes(consent) : null,
      phone_provided: phoneProvided, consent_provided: consentProvided,
    });
  }

  const { data: tournament, error: lookupError } = await supabaseAdmin
    .from("auction_tournaments").select("id,status").eq("slug", slug).maybeSingle();
  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 });
  if (!tournament) return NextResponse.json({ error: "Auction tournament not found." }, { status: 404 });
  if (tournament.status !== "setup") {
    return NextResponse.json({ error: "Player imports are locked after the auction starts." }, { status: 409 });
  }
  const { data: categories, error: categoriesError } = await supabaseAdmin
    .from("auction_categories").select("id,name").eq("tournament_id", tournament.id);
  if (categoriesError) return NextResponse.json({ error: `Unable to load auction categories: ${categoriesError.message}` }, { status: 500 });
  const categoryByName = new Map((categories ?? []).map((category) => [category.name.toLowerCase(), category]));
  const insertRows = [];
  for (const player of players) {
    const category = categoryByName.get(player.category.toLowerCase());
    if (!category) {
      return NextResponse.json({ error: `Category "${player.category}" is not configured for this tournament. Add it in tournament setup before importing players.` }, { status: 400 });
    }
    insertRows.push({ ...player, category: category.name, category_id: category.id });
  }
  const { error } = await supabaseAdmin.rpc("auction_import_players_with_contacts", { p_slug: slug, p_players: insertRows });
  if (error) {
    return NextResponse.json({
      error: error.code === "23505"
        ? "One or more player numbers conflict with an existing record."
        : `Unable to import players: ${error.message}`,
    }, { status: error.code === "23505" ? 409 : 500 });
  }
  return NextResponse.json({ imported: players.length }, { status: 201 });
}

export async function DELETE(request: Request, { params }: Context) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }
  const { slug } = await params;
  let body: { playerId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  const playerId = typeof body?.playerId === "string" ? body.playerId : "";
  if (!playerId) return NextResponse.json({ error: "Choose a valid player to delete." }, { status: 400 });

  const { data: tournament, error: tournamentError } = await supabaseAdmin
    .from("auction_tournaments").select("id,status,current_player_id").eq("slug", slug).maybeSingle();
  if (tournamentError) return NextResponse.json({ error: tournamentError.message }, { status: 500 });
  if (!tournament) return NextResponse.json({ error: "Auction tournament not found." }, { status: 404 });
  if (tournament.status !== "setup") {
    return NextResponse.json({ error: "Players can only be deleted before the auction starts." }, { status: 409 });
  }

  const { data, error } = await supabaseAdmin.from("auction_players")
    .delete()
    .eq("id", playerId)
    .eq("tournament_id", tournament.id)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: `Unable to delete player: ${error.message}` }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Player not found in this tournament." }, { status: 404 });
  return NextResponse.json({ success: true });
}

export async function PATCH(request: Request, { params }: Context) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Admin authentication required." }, { status: 401 });
  }
  const { slug } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid player record is required." }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  const playerNumber = Number(body.player_number);
  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";
  const age = body.age === null || body.age === undefined || body.age === "" ? null : Number(body.age);
  const battingStyle = typeof body.batting_style === "string" ? body.batting_style.trim() : "";
  const bowlingStyle = typeof body.bowling_style === "string" ? body.bowling_style.trim() : "";
  const previousTeam = typeof body.previous_team === "string" ? body.previous_team.trim() : "";
  const photoUrl = typeof body.photo_url === "string" ? body.photo_url.trim() : "";
  const phoneProvided = Object.hasOwn(body, "whatsapp_number");
  const phone = typeof body.whatsapp_number === "string" ? body.whatsapp_number.trim() : "";
  if (phoneProvided && (typeof body.whatsapp_number !== "string" || (phone && !/^\+[1-9]\d{6,14}$/.test(phone)))) {
    return NextResponse.json({ error: "Enter the mobile number with + and country code, or leave it blank." }, { status: 400 });
  }
  if (age !== null && (!Number.isInteger(age) || age < 1 || age > 100)) {
    return NextResponse.json({ error: "Age must be a whole number from 1 to 100, or blank." }, { status: 400 });
  }
  if (!id || !Number.isInteger(playerNumber) || playerNumber < 1 ||
      !fullName || fullName.length > 160 || !category || category.length > 80 ||
      role.length > 100 || battingStyle.length > 100 || bowlingStyle.length > 100 ||
      previousTeam.length > 120 || !validOptionalUrl(photoUrl)) {
    return NextResponse.json({ error: "Enter a valid player number, name, category, and optional photo URL." }, { status: 400 });
  }
  const { data: tournament, error: tournamentError } = await supabaseAdmin
    .from("auction_tournaments").select("id,status,current_player_id,current_bid").eq("slug", slug).maybeSingle();
  if (tournamentError) return NextResponse.json({ error: tournamentError.message }, { status: 500 });
  if (!tournament) return NextResponse.json({ error: "Auction tournament not found." }, { status: 404 });
  const { data: categories, error: categoriesError } = await supabaseAdmin
    .from("auction_categories").select("id,name").eq("tournament_id", tournament.id);
  if (categoriesError) return NextResponse.json({ error: `Unable to load auction categories: ${categoriesError.message}` }, { status: 500 });
  const categoryName = category;
  const categoryDefinition = (categories ?? []).find((item) => item.name.toLowerCase() === categoryName.toLowerCase());
  if (!categoryDefinition) {
    return NextResponse.json({ error: `Category "${categoryName}" is not configured for this tournament.` }, { status: 400 });
  }
  const { data: existingPlayer, error: existingPlayerError } = await supabaseAdmin.from("auction_players")
    .select("category_id,status").eq("id", id).eq("tournament_id", tournament.id).maybeSingle();
  if (existingPlayerError) return NextResponse.json({ error: existingPlayerError.message }, { status: 500 });
  if (!existingPlayer) return NextResponse.json({ error: "Player not found in this tournament." }, { status: 404 });
  if (existingPlayer.category_id !== categoryDefinition.id) {
    if (existingPlayer.status === "sold") {
      return NextResponse.json({ error: "Re-auction this player before changing their category." }, { status: 409 });
    }
    if (id === tournament.current_player_id && tournament.current_bid !== null) {
      return NextResponse.json({ error: "A player's category cannot be changed while they have an active bid." }, { status: 409 });
    }
  }

  const { data, error } = await supabaseAdmin.from("auction_players")
    .update({
      player_number: playerNumber,
      full_name: fullName,
      category: categoryDefinition.name,
      category_id: categoryDefinition.id,
      role: role || null,
      age,
      batting_style: battingStyle || null,
      bowling_style: bowlingStyle || null,
      previous_team: previousTeam || null,
      photo_url: photoUrl || null,
    })
    .eq("id", id)
    .eq("tournament_id", tournament.id)
    .select("id")
    .maybeSingle();
  if (error) {
    return NextResponse.json({
      error: error.code === "23505" ? `Player number ${playerNumber} is already in use.` : `Unable to update player: ${error.message}`,
    }, { status: error.code === "23505" ? 409 : 500 });
  }
  if (!data) return NextResponse.json({ error: "Player not found in this tournament." }, { status: 404 });
  if (phoneProvided) {
    const { data: updatedContact, error: contactError } = await supabaseAdmin.from("auction_player_contacts")
      .update({ whatsapp_number: phone || null, updated_at: new Date().toISOString() })
      .eq("player_id", id).select("player_id").maybeSingle();
    if (contactError) {
      console.error("Player mobile number update failed:", contactError.message);
      return NextResponse.json({ error: "Player details were saved, but the mobile number could not be saved." }, { status: 500 });
    }
    if (!updatedContact && phone) {
      const { error: insertError } = await supabaseAdmin.from("auction_player_contacts")
        .insert({ player_id: id, whatsapp_number: phone });
      if (insertError) {
        console.error("Player mobile number insert failed:", insertError.message);
        return NextResponse.json({ error: "Player details were saved, but the mobile number could not be saved." }, { status: 500 });
      }
    }
  }
  return NextResponse.json({ success: true });
}
