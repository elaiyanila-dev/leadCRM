-- Multi-client public lead form support
-- Adds:
-- 1. form_slug for clean public URLs like /lead-form/lokoapi
-- 2. wa_business_number for per-client WhatsApp redirect targets

alter table public.clients
  add column if not exists form_slug text;

alter table public.clients
  add column if not exists wa_business_number text;

-- Backfill a unique placeholder slug for existing rows.
-- Example: client-2676e1f0
update public.clients
set form_slug = 'client-' || left(id::text, 8)
where form_slug is null or btrim(form_slug) = '';

create unique index if not exists clients_form_slug_key
  on public.clients (form_slug);

comment on column public.clients.form_slug is
  'Public slug used in lead form URLs, e.g. /lead-form/lokoapi';

comment on column public.clients.wa_business_number is
  'WhatsApp business number used for customer redirect, digits only with country code';
