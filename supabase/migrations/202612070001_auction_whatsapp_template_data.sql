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
  v_player_name text;
  v_team_name text;
  v_tracking_failed boolean := false;
  v_configuration_missing boolean := false;
begin
  select * into v_tournament from public.auction_tournaments where slug = p_slug for update;
  perform public.auction_finalize_player(p_slug, p_result);

  if p_result = 'sold' and v_tournament.auction_mode = 'live' and v_tournament.whatsapp_notifications_enabled then
    if p_test_configured is not true
       or v_tournament.whatsapp_phone_number_id is null
       or v_tournament.whatsapp_template_name is null then
      v_configuration_missing := true;
    else
      begin
        select full_name into v_player_name
        from public.auction_players
        where id = v_tournament.current_player_id and tournament_id = v_tournament.id;
        if not found then
          raise exception 'Sold player could not be found for WhatsApp notification.';
        end if;

        select name into v_team_name
        from public.auction_teams
        where id = v_tournament.current_bid_team_id and tournament_id = v_tournament.id;
        if not found then
          raise exception 'Sold team could not be found for WhatsApp notification.';
        end if;

        insert into public.auction_whatsapp_sale_tests (tournament_id, player_id)
        values (v_tournament.id, v_tournament.current_player_id)
        returning id into v_test_id;
      exception when others then
        v_tracking_failed := true;
      end;
    end if;
  end if;

  return jsonb_build_object(
    'test_id', v_test_id,
    'tracking_failed', v_tracking_failed,
    'configuration_missing', v_configuration_missing,
    'template_data', case when v_test_id is null then null else jsonb_build_object(
      'tournament_name', v_tournament.name,
      'player_name', v_player_name,
      'team_name', v_team_name,
      'auction_value', v_tournament.current_bid
    ) end
  );
end;
$$;

revoke all on function public.auction_finalize_player_with_whatsapp_test_v2(text, text, boolean) from public, anon, authenticated;
grant execute on function public.auction_finalize_player_with_whatsapp_test_v2(text, text, boolean) to service_role;
