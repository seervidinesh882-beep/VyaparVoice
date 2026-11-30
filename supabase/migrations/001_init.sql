-- VyaparVoice cloud schema foundation.
-- This migration is NOT used by the local JSON development backend.
-- Apply only after creating a Supabase project and reviewing the RLS policies.

create extension if not exists pgcrypto;

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  owner_id uuid not null references auth.users(id) on delete cascade,
  currency text not null default 'INR' check (currency = 'INR'),
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  phone text,
  opening_balance numeric(14,2) not null default 0 check (opening_balance >= 0),
  created_at timestamptz not null default now(),
  unique (id, shop_id)
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  phone text,
  created_at timestamptz not null default now(),
  unique (id, shop_id)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid,
  supplier_id uuid,
  name text not null check (char_length(name) between 1 and 100),
  amount numeric(14,2) not null check (amount > 0),
  transaction_type text not null check (transaction_type in ('credit','payment','sale','expense','supplier_payment')),
  description text not null default '' check (char_length(description) <= 300),
  status text not null default 'posted' check (status in ('posted','pending','void')),
  source text not null default 'manual' check (source in ('manual','voice','import')),
  idempotency_key text,
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (customer_id, shop_id) references public.customers(id, shop_id),
  foreign key (supplier_id, shop_id) references public.suppliers(id, shop_id),
  unique (shop_id, idempotency_key)
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists customers_shop_name_idx on public.customers(shop_id, lower(name));
create index if not exists transactions_shop_created_idx on public.transactions(shop_id, created_at desc);
create index if not exists transactions_customer_idx on public.transactions(customer_id, created_at desc);
create index if not exists audit_log_shop_created_idx on public.audit_log(shop_id, created_at desc);

create or replace function public.user_owns_shop(target_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.shops
    where id = target_shop_id and owner_id = auth.uid()
  );
$$;

revoke all on function public.user_owns_shop(uuid) from public;
grant execute on function public.user_owns_shop(uuid) to authenticated;

alter table public.shops enable row level security;
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
alter table public.transactions enable row level security;
alter table public.audit_log enable row level security;

create policy "shop owners can read their shops" on public.shops
  for select to authenticated using (owner_id = auth.uid());
create policy "users can create their own shop" on public.shops
  for insert to authenticated with check (owner_id = auth.uid());
create policy "shop owners can update their shops" on public.shops
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "shop owners read customers" on public.customers
  for select to authenticated using (public.user_owns_shop(shop_id));
create policy "shop owners add customers" on public.customers
  for insert to authenticated with check (public.user_owns_shop(shop_id));
create policy "shop owners update customers" on public.customers
  for update to authenticated using (public.user_owns_shop(shop_id)) with check (public.user_owns_shop(shop_id));

create policy "shop owners read suppliers" on public.suppliers
  for select to authenticated using (public.user_owns_shop(shop_id));
create policy "shop owners add suppliers" on public.suppliers
  for insert to authenticated with check (public.user_owns_shop(shop_id));
create policy "shop owners update suppliers" on public.suppliers
  for update to authenticated using (public.user_owns_shop(shop_id)) with check (public.user_owns_shop(shop_id));

create policy "shop owners read transactions" on public.transactions
  for select to authenticated using (public.user_owns_shop(shop_id));
create policy "shop owners add transactions" on public.transactions
  for insert to authenticated with check (public.user_owns_shop(shop_id));
create policy "shop owners update transactions" on public.transactions
  for update to authenticated using (public.user_owns_shop(shop_id)) with check (public.user_owns_shop(shop_id));

create policy "shop owners can read audit history" on public.audit_log
  for select to authenticated using (public.user_owns_shop(shop_id));
create policy "shop owners can append audit history" on public.audit_log
  for insert to authenticated with check (public.user_owns_shop(shop_id));
