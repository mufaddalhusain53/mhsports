update public.qc100_jersey_requests
set team = 'Royal Strikers'
where team = 'Strikers';

update public.qc100_jersey_requests
set team = 'Qlarity Mavericks'
where team = 'Mavericks';

alter table public.qc100_jersey_requests
  drop constraint qc100_jersey_requests_team_check,
  add constraint qc100_jersey_requests_team_check
    check (team in ('Ezzi United', 'Multiplize Highlanders', 'Qlarity Mavericks', 'Royal Strikers'));
