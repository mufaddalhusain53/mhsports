alter table public.auction_tournaments
  drop constraint if exists auction_tournaments_color_theme_check;

alter table public.auction_tournaments
  add constraint auction_tournaments_color_theme_check
  check (color_theme in (
    'blue', 'emerald', 'crimson', 'violet', 'orange', 'teal', 'magenta', 'gold',
    'light-sky', 'light-mint', 'light-lavender', 'light-peach'
  ));
