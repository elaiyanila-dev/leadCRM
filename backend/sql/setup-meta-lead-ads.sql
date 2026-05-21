-- Run this in the Supabase SQL Editor.
-- It adds the fields needed for real Facebook / Instagram lead-form routing.

alter table public.clients
  add column if not exists meta_page_id text;

alter table public.clients
  add column if not exists meta_form_id text;

alter table public.clients
  add column if not exists meta_access_token text;

alter table public.leads
  add column if not exists meta_lead_id text;

alter table public.leads
  add column if not exists meta_page_id text;

alter table public.leads
  add column if not exists meta_form_id text;

alter table public.leads
  add column if not exists meta_campaign_id text;

alter table public.leads
  add column if not exists meta_ad_id text;

alter table public.leads
  add column if not exists meta_adset_id text;

create unique index if not exists leads_meta_lead_id_key
  on public.leads (meta_lead_id)
  where meta_lead_id is not null;

comment on column public.clients.meta_page_id is
  'Meta Page ID used to route Facebook/Instagram leadgen webhooks to the correct CRM client.';

comment on column public.clients.meta_form_id is
  'Meta Instant Form ID used to route leadgen webhooks to the correct CRM client.';

comment on column public.clients.meta_access_token is
  'Optional Meta Page/System User access token override for fetching lead details by leadgen_id.';

comment on column public.leads.meta_lead_id is
  'Unique leadgen_id received from Meta Lead Ads webhooks.';

comment on column public.leads.meta_page_id is
  'Meta Page ID attached to the leadgen webhook event.';

comment on column public.leads.meta_form_id is
  'Meta Form ID attached to the leadgen webhook event.';

comment on column public.leads.meta_campaign_id is
  'Meta campaign ID returned when resolving a leadgen_id.';

comment on column public.leads.meta_ad_id is
  'Meta ad ID returned when resolving a leadgen_id.';

comment on column public.leads.meta_adset_id is
  'Meta ad set ID returned when resolving a leadgen_id.';

grant usage on schema public to service_role;

grant select, update
on table public.clients
to service_role;

grant select, insert, update
on table public.leads
to service_role;

-- Verify the fields exist.
select
  table_name,
  column_name
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'clients' and column_name in ('meta_page_id', 'meta_form_id', 'meta_access_token'))
    or
    (table_name = 'leads' and column_name in ('meta_lead_id', 'meta_page_id', 'meta_form_id', 'meta_campaign_id', 'meta_ad_id', 'meta_adset_id'))
  )
order by table_name, column_name;
