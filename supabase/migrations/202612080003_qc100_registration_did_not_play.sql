alter table public.qc100_player_registrations
  drop constraint if exists qc100_player_registrations_season1_team_check;

update public.qc100_player_registrations
set season1_team = 'Did Not Play'
where season1_team = 'Not played';

alter table public.qc100_player_registrations
  add constraint qc100_player_registrations_season1_team_check
  check (
    season1_team in (
      'Ezzi United',
      'Multiplize highlanders',
      'Mavericks',
      'Strikers',
      'Did Not Play'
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
      'Left Arm Chinaman',
      'I Do Not Bowl'
    )
  );
