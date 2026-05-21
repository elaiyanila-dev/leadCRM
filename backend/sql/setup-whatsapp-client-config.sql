alter table public.clients
  add column if not exists wa_phone_id text;

alter table public.clients
  add column if not exists wa_token text;

alter table public.clients
  add column if not exists wa_template_name text;

alter table public.clients
  add column if not exists wa_template_lang text;

alter table public.clients
  add column if not exists wa_template_params text;

comment on column public.clients.wa_phone_id is
  'WhatsApp Cloud API phone number ID for this client workspace.';

comment on column public.clients.wa_token is
  'Optional WhatsApp Cloud API access token override for this client workspace.';

comment on column public.clients.wa_template_name is
  'Default WhatsApp template name used for automated first replies in this workspace.';

comment on column public.clients.wa_template_lang is
  'Default WhatsApp template language code such as en_US.';

comment on column public.clients.wa_template_params is
  'Comma-separated template parameter keys such as name,campaign,business_name.';

notify pgrst, 'reload schema';
