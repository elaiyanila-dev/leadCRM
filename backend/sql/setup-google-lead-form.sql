alter table public.clients
  add column if not exists google_webhook_key text;

comment on column public.clients.google_webhook_key is
  'Shared secret configured in the client Google Lead Form Asset webhook setup. Incoming requests are rejected if the payload google_key does not match this value.';

notify pgrst, 'reload schema';
