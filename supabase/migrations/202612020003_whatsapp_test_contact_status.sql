alter table public.auction_whatsapp_sale_tests
  drop constraint if exists auction_whatsapp_sale_tests_status_check;

alter table public.auction_whatsapp_sale_tests
  add constraint auction_whatsapp_sale_tests_status_check
  check (status in ('pending', 'sending', 'accepted', 'rejected', 'uncertain', 'no_consent', 'no_number', 'contact_error'));
