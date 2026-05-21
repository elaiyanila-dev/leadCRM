-- Run this in the Supabase SQL Editor.
-- It creates the CRM auth tables used by workspace signup and login.

create extension if not exists pgcrypto;

create table if not exists public.crm_users (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists crm_users_email_key
  on public.crm_users (email);

create table if not exists public.client_memberships (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references public.crm_users(id) on delete cascade,
  role text not null default 'member',
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists client_memberships_user_client_key
  on public.client_memberships (user_id, client_id);

create table if not exists public.crm_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.crm_users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default timezone('utc', now()),
  last_seen_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists crm_sessions_token_hash_key
  on public.crm_sessions (token_hash);

create index if not exists crm_sessions_user_id_idx
  on public.crm_sessions (user_id);

comment on table public.crm_users is
  'Application-level CRM users for self-serve client onboarding.';

comment on table public.client_memberships is
  'Maps CRM users to the client workspaces they can access.';

comment on table public.crm_sessions is
  'Hashed opaque session tokens for CRM logins.';

grant usage on schema public to service_role;

grant select, insert, update, delete
on table public.crm_users,
         public.client_memberships,
         public.crm_sessions
to service_role;

-- Verify the tables exist.
select tablename
from pg_catalog.pg_tables
where schemaname = 'public'
  and tablename in ('crm_users', 'client_memberships', 'crm_sessions')
order by tablename;
