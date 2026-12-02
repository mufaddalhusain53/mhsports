alter table public.auction_tournaments
  add column if not exists whatsapp_notifications_enabled boolean not null default false;

alter table public.auction_whatsapp_sale_tests
  drop constraint if exists auction_whatsapp_sale_tests_status_check;
alter table public.auction_whatsapp_sale_tests
  add constraint auction_whatsapp_sale_tests_status_check
  check (status in ('pending', 'sending', 'accepted', 'rejected', 'uncertain', 'no_consent', 'no_number', 'contact_error', 'disabled', 'settings_error'));

create or replace function public.auction_finalize_player_with_whatsapp_test_v2(
  p_slug text, p_result text, p_test_configured boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament public.auction_tournaments%rowtype;
  v_test_id uuid;
  v_tracking_failed boolean := false;
  v_configuration_missing boolean := false;
begin
  select * into v_tournament from public.auction_tournaments where slug = p_slug for update;
  perform public.auction_finalize_player(p_slug, p_result);

  if p_result = 'sold' and v_tournament.auction_mode = 'live' and v_tournament.whatsapp_notifications_enabled then
    if p_test_configured is not true then
      v_configuration_missing := true;
    else
      begin
        insert into public.auction_whatsapp_sale_tests (tournament_id, player_id)
        values (v_tournament.id, v_tournament.current_player_id)
        returning id into v_test_id;
      exception when others then
        v_tracking_failed := true;
      end;
    end if;
  end if;

  return jsonb_build_object('test_id', v_test_id, 'tracking_failed', v_tracking_failed, 'configuration_missing', v_configuration_missing);
end;
$$;

revoke all on function public.auction_finalize_player_with_whatsapp_test_v2(text, text, boolean) from public, anon, authenticated;
grant execute on function public.auction_finalize_player_with_whatsapp_test_v2(text, text, boolean) to service_role;

create or replace function public.auction_finalize_player_with_whatsapp_test(p_slug text, p_result text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.auction_finalize_player_with_whatsapp_test_v2(p_slug, p_result, true);
$$;
