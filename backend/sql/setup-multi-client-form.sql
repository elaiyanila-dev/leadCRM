-- Run this in the Supabase SQL Editor.
-- It adds a public slug for clean form links and a dedicated WhatsApp number per client.

alter table public.clients
  add column if not exists form_slug text;

alter table public.clients
  add column if not exists wa_business_number text;

-- Give every existing client a unique placeholder slug.
-- Example result: client-2676e1f0
update public.clients
set form_slug = 'client-' || left(id::text, 8)
where form_slug is null or btrim(form_slug) = '';

create unique index if not exists clients_form_slug_key
  on public.clients (form_slug);

-- Check current client rows.
select
  id,
  form_slug,
  wa_business_number
from public.clients
order by id;

-- After this, update each client with a friendly slug and WhatsApp number.
-- Replace the sample values below with your real client IDs and numbers.

-- update public.clients
-- set form_slug = 'lokoapi',
--     wa_business_number = '919876543210'
-- where id = '2676e1f0-05f7-4ee6-b30e-556d23917b94';

-- update public.clients
-- set form_slug = 'abc-solar',
--     wa_business_number = '918888777666'
-- where id = 'PUT-CLIENT-2-ID-HERE';

-- Final check.
select
  id,
  form_slug,
  wa_business_number
from public.clients
order by form_slug;
