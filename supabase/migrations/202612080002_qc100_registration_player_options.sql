alter table public.qc100_player_registrations
  drop constraint if exists qc100_player_registrations_role_check;

alter table public.qc100_player_registrations
  add constraint qc100_player_registrations_role_check
  check (
    role in (
      'Batsman',
      'Bowler',
      'Wicket Keeper',
      'All Rounder',
      'Batting All Rounder',
      'Bowling All Rounder'
    )
  );

alter table public.qc100_player_registrations
  drop constraint if exists qc100_player_registrations_bowling_style_check;

alter table public.qc100_player_registrations
  add constraint qc100_player_registrations_bowling_style_check
  check (
    bowling_style in (
      'Right-Arm Medium',
      'Left-Arm Medium',
      'Off Spin',
      'Leg break',
      'Orthodox',
      'Chinaman',
      'Left Arm Orthodox',
      'Left Arm Chinaman'
    )
  );
