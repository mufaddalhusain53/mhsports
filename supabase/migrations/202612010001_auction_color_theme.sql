alter table public.auction_tournaments
  add column if not exists color_theme text not null default 'blue'
    check (color_theme in ('blue', 'emerald', 'crimson', 'violet'));
