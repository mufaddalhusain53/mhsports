import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const getTournamentIdentity = cache(async (slug: string) => {
  const { data, error } = await supabaseAdmin
    .from("auction_tournaments")
    .select("name,tournament_logo_url")
    .eq("slug", slug)
    .maybeSingle();
  if (error) console.error("Unable to load auction tournament identity:", error.message);
  return { data, error };
});
