-- Row Level Security (RLS) hardening for leadcrm.
--
-- The backend authenticates with the Supabase service_role key, which BYPASSES RLS
-- by design. Enabling RLS on these tables therefore changes nothing about
-- normal backend behavior — it adds a safety net so that:
--   * a stolen/mis-issued anon key cannot read any tenant data
--   * a future direct-from-frontend query (without proper auth) is denied by default
--   * a SQL-injection that escapes a backend filter cannot leak across tenants
--
-- The `force` clause makes RLS apply even to the table owner (postgres role) when
-- not using service_role — useful defense if a connection ever logs in as owner.
--
-- We do NOT define permissive policies. Implicit deny is the goal; service_role
-- bypasses the deny. If we later expose direct-from-frontend reads, add explicit
-- per-table policies keyed off a JWT claim (e.g. auth.jwt() ->> 'client_id').

alter table public.clients               enable row level security;
alter table public.clients               force  row level security;

alter table public.leads                 enable row level security;
alter table public.leads                 force  row level security;

alter table public.messages              enable row level security;
alter table public.messages              force  row level security;

alter table public.crm_users             enable row level security;
alter table public.crm_users             force  row level security;

alter table public.client_memberships    enable row level security;
alter table public.client_memberships    force  row level security;

alter table public.crm_sessions          enable row level security;
alter table public.crm_sessions          force  row level security;

alter table public.crm_password_resets   enable row level security;
alter table public.crm_password_resets   force  row level security;

alter table public.client_fb_pages       enable row level security;
alter table public.client_fb_pages       force  row level security;

-- Service role is exempt; nothing else needed for the current backend.
-- Anon/authenticated keys get implicit deny on all listed tables.

-- Helper for verification scripts — returns per-table RLS state.
create or replace function public.leadcrm_rls_state()
returns table(table_name text, rls_enabled boolean, rls_forced boolean)
language sql
security definer
set search_path = public
as $$
  select c.relname::text, c.relrowsecurity, c.relforcerowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in (
      'clients','leads','messages','crm_users','client_memberships',
      'crm_sessions','crm_password_resets','client_fb_pages'
    )
  order by c.relname;
$$;

revoke all on function public.leadcrm_rls_state() from public;
grant execute on function public.leadcrm_rls_state() to service_role;

notify pgrst, 'reload schema';
