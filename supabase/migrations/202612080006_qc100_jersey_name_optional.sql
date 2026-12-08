alter table public.qc100_jersey_requests
  drop constraint qc100_jersey_requests_jersey_name_check,
  add constraint qc100_jersey_requests_jersey_name_check
    check (char_length(jersey_name) <= 100);
