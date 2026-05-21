-- Billing tables for Razorpay integration.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  plan_key text not null,
  status text not null default 'pending',
  razorpay_subscription_id text,
  razorpay_customer_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_status_check check (status in ('pending','active','past_due','cancelled','halted','expired'))
);

create index if not exists subscriptions_client_id_idx on public.subscriptions (client_id);
create index if not exists subscriptions_razorpay_subscription_id_idx on public.subscriptions (razorpay_subscription_id);

create table if not exists public.billing_orders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  plan_key text not null,
  amount_paise integer not null,
  currency text not null default 'INR',
  status text not null default 'created',
  razorpay_order_id text unique,
  razorpay_payment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_orders_status_check check (status in ('created','attempted','paid','failed','cancelled'))
);

create index if not exists billing_orders_client_id_idx on public.billing_orders (client_id);

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  order_id uuid references public.billing_orders(id) on delete set null,
  event_type text not null,
  razorpay_event_id text,
  raw_payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists billing_events_client_id_idx on public.billing_events (client_id);
create unique index if not exists billing_events_razorpay_event_id_idx on public.billing_events (razorpay_event_id) where razorpay_event_id is not null;

alter table public.subscriptions  enable row level security;
alter table public.subscriptions  force  row level security;
alter table public.billing_orders enable row level security;
alter table public.billing_orders force  row level security;
alter table public.billing_events enable row level security;
alter table public.billing_events force  row level security;

notify pgrst, 'reload schema';
