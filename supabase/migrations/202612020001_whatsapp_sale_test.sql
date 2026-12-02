create table if not exists public.auction_whatsapp_sale_tests (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.auction_tournaments(id) on delete cascade,
  player_id uuid not null references public.auction_players(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'sending', 'accepted', 'rejected', 'uncertain')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.auction_whatsapp_sale_tests enable row level security;
revoke all on public.auction_whatsapp_sale_tests from public, anon, authenticated;
grant select, insert, update on public.auction_whatsapp_sale_tests to service_role;
create index if not exists auction_whatsapp_sale_tests_tournament_created_idx
  on public.auction_whatsapp_sale_tests (tournament_id, created_at desc);

create or replace function public.auction_finalize_player_with_whatsapp_test(p_slug text, p_result text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.auction_tournaments%rowtype;
  v_test_id uuid;
  v_tracking_failed boolean := false;
begin
  select * into v_tournament from public.auction_tournaments where slug = p_slug for update;
  perform public.auction_finalize_player(p_slug, p_result);

  if p_result = 'sold' and v_tournament.auction_mode = 'live' then
    begin
      insert into public.auction_whatsapp_sale_tests (tournament_id, player_id)
      values (v_tournament.id, v_tournament.current_player_id)
      returning id into v_test_id;
    exception when others then
      v_tracking_failed := true;
    end;
  end if;

  return jsonb_build_object('test_id', v_test_id, 'tracking_failed', v_tracking_failed);
end;
$$;

revoke all on function public.auction_finalize_player_with_whatsapp_test(text, text) from public, anon, authenticated;
grant execute on function public.auction_finalize_player_with_whatsapp_test(text, text) to service_role;
