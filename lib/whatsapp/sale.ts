import { supabaseAdmin } from "@/lib/supabase/admin";
import { isWhatsAppTemplateLanguage, type WhatsAppTemplateLanguage } from "@/lib/whatsapp/template-language";

type TestConfig =
  | { error: string }
  | { token: string };

export type SaleTemplateData = {
  tournamentName: string;
  playerName: string;
  teamName: string;
  auctionValue: string;
  auctionLink: string;
};

export function saleTestConfig(): TestConfig {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) return { error: "WhatsApp access token is missing." };
  return { token };
}

type ReadyConfig = Extract<TestConfig, { token: string }>;
type Outcome = "accepted" | "rejected" | "uncertain" | "no_consent" | "no_number" | "contact_error" | "disabled" | "settings_error";

async function recordOutcome(id: string, status: Outcome) {
  const { error } = await supabaseAdmin.from("auction_whatsapp_sale_tests")
    .update({ status, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "sending");
  if (error) console.error("WhatsApp sale test outcome could not be recorded:", error.message);
}

export async function dispatchSaleTest(id: string, config: ReadyConfig, templateData: SaleTemplateData) {
  const { data: claimed, error: claimError } = await supabaseAdmin.from("auction_whatsapp_sale_tests")
    .update({ status: "sending", updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending").select("player_id,tournament_id").maybeSingle();
  if (claimError) {
    console.error("WhatsApp sale test could not be claimed:", claimError.message);
    return;
  }
  if (!claimed) return;

  let contact: { whatsapp_number: string | null; player_consent: boolean | null } | null;
  try {
    const result = await supabaseAdmin.from("auction_player_contacts")
      .select("whatsapp_number,player_consent").eq("player_id", claimed.player_id).maybeSingle();
    if (result.error) {
      console.error("WhatsApp sale test contact lookup failed:", result.error.message);
      await recordOutcome(id, "contact_error");
      return;
    }
    contact = result.data;
  } catch {
    console.error("WhatsApp sale test contact lookup failed.");
    await recordOutcome(id, "contact_error");
    return;
  }
  if (!contact || contact.player_consent !== true) {
    await recordOutcome(id, "no_consent");
    return;
  }
  if (typeof contact.whatsapp_number !== "string" || !/^\+[1-9]\d{6,14}$/.test(contact.whatsapp_number)) {
    await recordOutcome(id, "no_number");
    return;
  }

  let sender: { phoneNumberId: string; templateName: string; templateLanguage: WhatsAppTemplateLanguage };
  try {
    const { data: tournament, error } = await supabaseAdmin.from("auction_tournaments")
      .select("whatsapp_notifications_enabled,whatsapp_phone_number_id,whatsapp_template_name,whatsapp_template_language").eq("id", claimed.tournament_id).maybeSingle();
    if (error || !tournament) {
      console.error("WhatsApp sale test setting could not be checked.");
      await recordOutcome(id, "settings_error");
      return;
    }
    if (tournament.whatsapp_notifications_enabled !== true) {
      await recordOutcome(id, "disabled");
      return;
    }
    const phoneNumberId = tournament.whatsapp_phone_number_id;
    const templateName = tournament.whatsapp_template_name;
    const templateLanguage = tournament.whatsapp_template_language;
    if (typeof phoneNumberId !== "string" || !/^\d{1,30}$/.test(phoneNumberId)
      || typeof templateName !== "string" || !/^[a-z0-9_]{1,512}$/.test(templateName)
      || !isWhatsAppTemplateLanguage(templateLanguage)) {
      await recordOutcome(id, "settings_error");
      return;
    }
    sender = { phoneNumberId, templateName, templateLanguage };
  } catch {
    console.error("WhatsApp sale test setting could not be checked.");
    await recordOutcome(id, "settings_error");
    return;
  }

  let status: Outcome = "uncertain";
  try {
    const response = await fetch(`https://graph.facebook.com/v25.0/${sender.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: contact.whatsapp_number,
        type: "template",
        template: {
          name: sender.templateName,
          language: { code: sender.templateLanguage },
          components: [
            {
              type: "header",
              parameters: [{ type: "text", parameter_name: "tournament_name", text: templateData.tournamentName }],
            },
            {
              type: "body",
              parameters: [
                { type: "text", parameter_name: "tournament_name", text: templateData.tournamentName },
                { type: "text", parameter_name: "player_name", text: templateData.playerName },
                { type: "text", parameter_name: "team_name", text: templateData.teamName },
                { type: "text", parameter_name: "auction_value", text: templateData.auctionValue },
                { type: "text", parameter_name: "auction_link", text: templateData.auctionLink },
              ],
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (response.status >= 400 && response.status < 500) {
      status = "rejected";
      let errorCode: number | undefined;
      let errorSubcode: number | undefined;
      let parameterMismatch: string | undefined;
      try {
        const body: unknown = await response.json();
        if (body && typeof body === "object" && "error" in body &&
            body.error && typeof body.error === "object") {
          if ("code" in body.error && typeof body.error.code === "number") errorCode = body.error.code;
          if ("error_subcode" in body.error && typeof body.error.error_subcode === "number") errorSubcode = body.error.error_subcode;
          if ("error_data" in body.error && body.error.error_data &&
              typeof body.error.error_data === "object" && "details" in body.error.error_data &&
              typeof body.error.error_data.details === "string") {
            const match = /^(header|body|button): number of localizable_params \((\d+)\) does not match the expected number of params \((\d+)\)$/i.exec(body.error.error_data.details);
            if (match) parameterMismatch = `${match[1].toLowerCase()}:${match[2]}/${match[3]}`;
          }
        }
      } catch {
        // Meta may return a non-JSON error; the HTTP status is still useful.
      }
      console.error(
        `WhatsApp sale message rejected by Meta: testId=${id} httpStatus=${response.status} errorCode=${errorCode ?? "unavailable"} errorSubcode=${errorSubcode ?? "unavailable"} parameterMismatch=${parameterMismatch ?? "unavailable"}`,
      );
    } else if (response.ok) {
      const body: unknown = await response.json();
      if (body && typeof body === "object" && "messages" in body &&
          Array.isArray(body.messages) && typeof body.messages[0]?.id === "string" && body.messages[0].id) {
        status = "accepted";
      }
    }
  } catch {
    // The request may have reached Meta; do not retry an uncertain result.
  }
  await recordOutcome(id, status);
}
