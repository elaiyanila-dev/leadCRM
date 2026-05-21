-- Fix: service_role + anon + authenticated roles need explicit grants on the
-- new billing tables. Supabase usually auto-grants via default privileges, but
-- that didn't kick in here. Without this, /api/billing/* returns 500 with
-- "permission denied for table subscriptions".

grant usage on schema public to anon, authenticated, service_role;

grant all on public.subscriptions  to service_role;
grant all on public.billing_orders to service_role;
grant all on public.billing_events to service_role;

-- anon + authenticated stay locked out by RLS (no policies = implicit deny).
grant select on public.subscriptions  to anon, authenticated;
grant select on public.billing_orders to anon, authenticated;
grant select on public.billing_events to anon, authenticated;

notify pgrst, 'reload schema';
