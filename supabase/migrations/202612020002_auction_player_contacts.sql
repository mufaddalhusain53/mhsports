create table if not exists public.auction_player_contacts (
  player_id uuid primary key references public.auction_players(id) on delete cascade,
  whatsapp_number text check (whatsapp_number is null or whatsapp_number ~ '^\+[1-9][0-9]{6,14}$'),
  player_consent boolean,
  updated_at timestamptz not null default now()
);

alter table public.auction_player_contacts enable row level security;
revoke all on public.auction_player_contacts from public, anon, authenticated;
grant select, insert, update, delete on public.auction_player_contacts to service_role;

create or replace function public.auction_import_players_with_contacts(p_slug text, p_players jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.auction_tournaments%rowtype;
begin
  select * into v_tournament from public.auction_tournaments where slug = p_slug for update;
  if not found then raise exception 'Auction tournament not found.'; end if;
  if v_tournament.status <> 'setup' then raise exception 'Player imports are locked after the auction starts.'; end if;

  insert into public.auction_players (
    tournament_id, player_number, full_name, category, category_id, role,
    batting_style, bowling_style, previous_team, photo_url
  )
  select v_tournament.id, r.player_number, r.full_name, r.category, r.category_id, r.role,
    r.batting_style, r.bowling_style, r.previous_team, r.photo_url
  from jsonb_to_recordset(p_players) as r(
    player_number integer, full_name text, category text, category_id uuid, role text,
    batting_style text, bowling_style text, previous_team text, photo_url text
  )
  on conflict (tournament_id, player_number) do update set
    full_name = excluded.full_name, category = excluded.category, category_id = excluded.category_id,
    role = excluded.role, batting_style = excluded.batting_style, bowling_style = excluded.bowling_style,
    previous_team = excluded.previous_team, photo_url = excluded.photo_url;

  insert into public.auction_player_contacts (player_id, whatsapp_number, player_consent)
  select p.id, r.whatsapp_number, r.player_consent
  from jsonb_to_recordset(p_players) as r(
    player_number integer, whatsapp_number text, player_consent boolean,
    phone_provided boolean, consent_provided boolean
  )
  join public.auction_players p on p.tournament_id = v_tournament.id and p.player_number = r.player_number
  where r.phone_provided or r.consent_provided
  on conflict (player_id) do nothing;

  update public.auction_player_contacts c
  set whatsapp_number = case when r.phone_provided then r.whatsapp_number else c.whatsapp_number end,
      player_consent = case when r.consent_provided then r.player_consent else c.player_consent end,
      updated_at = now()
  from jsonb_to_recordset(p_players) as r(
    player_number integer, whatsapp_number text, player_consent boolean,
    phone_provided boolean, consent_provided boolean
  )
  join public.auction_players p on p.tournament_id = v_tournament.id and p.player_number = r.player_number
  where c.player_id = p.id and (r.phone_provided or r.consent_provided);
end;
$$;

revoke all on function public.auction_import_players_with_contacts(text, jsonb) from public, anon, authenticated;
grant execute on function public.auction_import_players_with_contacts(text, jsonb) to service_role;
