-- Password reset tokens. One row per reset request; consumed-once via used_at.

create table if not exists public.crm_password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.crm_users(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists crm_password_resets_token_hash_key
  on public.crm_password_resets (token_hash);

create index if not exists crm_password_resets_user_id_idx
  on public.crm_password_resets (user_id);

comment on table public.crm_password_resets is
  'One-time-use password reset tokens (hashed). Short-lived, single-use.';

grant select, insert, update, delete on table public.crm_password_resets to service_role;
