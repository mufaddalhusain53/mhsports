alter table public.auction_tournaments
  add column whatsapp_template_language text not null default 'en_US'
  check (whatsapp_template_language in ('en', 'en_US'));
