alter table public.qc100_player_registrations
  add column if not exists summary_token_hash text;

create unique index if not exists qc100_player_registrations_summary_token_hash_unique
  on public.qc100_player_registrations (summary_token_hash)
  where summary_token_hash is not null;
