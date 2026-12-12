
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  base_price_ngn numeric(14,2) check (base_price_ngn is null or base_price_ngn >= 0),
  unit text not null default 'kg',
  image_urls text[] not null default '{}',
  allowed_countries text[] not null default array['NG']::text[],
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wishlist (
  customer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(customer_id, product_id)
);

create table if not exists public.product_inquiries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  destination_country text not null,
  message text not null default '',
  status text not null default 'new' check (status in ('new','in_review','quoted','accepted','declined','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null default 'General enquiry',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  original_language text not null default 'en',
  created_at timestamptz not null default now()
);

create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.product_inquiries(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id),
  currency_code text not null default 'NGN',
  exchange_rate numeric(18,8),
  subtotal numeric(14,2) not null default 0,
  shipping_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  valid_until timestamptz,
  status text not null default 'draft' check (status in ('draft','sent','accepted','rejected','expired')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  quotation_id uuid references public.quotations(id) on delete set null,
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment','payment_review','confirmed','processing','shipped','delivered','cancelled')),
  total_amount numeric(14,2) not null default 0,
  currency_code text not null default 'NGN',
  destination text,
  tracking_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_submissions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  receipt_path text,
  transfer_reference text,
  amount numeric(14,2) not null check (amount > 0),
  currency_code text not null default 'NGN',
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
after insert on auth.users
for each row execute function private.handle_new_user();

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.wishlist enable row level security;
alter table public.product_inquiries enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.quotations enable row level security;
alter table public.orders enable row level security;
alter table public.payment_submissions enable row level security;
alter table public.notifications enable row level security;
alter table public.site_settings enable row level security;

drop policy if exists "profiles_read_own_or_admin" on public.profiles;
create policy "profiles_read_own_or_admin" on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories for select to anon, authenticated using (true);
drop policy if exists "categories_admin_manage" on public.categories;
create policy "categories_admin_manage" on public.categories for all to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "products_public_read_active" on public.products;
create policy "products_public_read_active" on public.products for select to anon, authenticated
using (is_active = true or (select private.is_admin()));
drop policy if exists "products_admin_manage" on public.products;
create policy "products_admin_manage" on public.products for all to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "wishlist_owner_all" on public.wishlist;
create policy "wishlist_owner_all" on public.wishlist for all to authenticated
using (customer_id = (select auth.uid())) with check (customer_id = (select auth.uid()));

drop policy if exists "inquiries_owner_or_admin_read" on public.product_inquiries;
create policy "inquiries_owner_or_admin_read" on public.product_inquiries for select to authenticated
using (customer_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "inquiries_owner_insert" on public.product_inquiries;
create policy "inquiries_owner_insert" on public.product_inquiries for insert to authenticated
with check (customer_id = (select auth.uid()));
drop policy if exists "inquiries_admin_update" on public.product_inquiries;
create policy "inquiries_admin_update" on public.product_inquiries for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "conversations_owner_or_admin_read" on public.conversations;
create policy "conversations_owner_or_admin_read" on public.conversations for select to authenticated
using (customer_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "conversations_owner_insert" on public.conversations;
create policy "conversations_owner_insert" on public.conversations for insert to authenticated
with check (customer_id = (select auth.uid()));
drop policy if exists "conversations_admin_update" on public.conversations;
create policy "conversations_admin_update" on public.conversations for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "messages_conversation_participants_read" on public.messages;
create policy "messages_conversation_participants_read" on public.messages for select to authenticated
using (exists (select 1 from public.conversations c where c.id = conversation_id and (c.customer_id = (select auth.uid()) or (select private.is_admin()))));
drop policy if exists "messages_participants_insert" on public.messages;
create policy "messages_participants_insert" on public.messages for insert to authenticated
with check (sender_id = (select auth.uid()) and exists (select 1 from public.conversations c where c.id = conversation_id and (c.customer_id = (select auth.uid()) or (select private.is_admin()))));

drop policy if exists "quotations_customer_or_admin_read" on public.quotations;
create policy "quotations_customer_or_admin_read" on public.quotations for select to authenticated
using (customer_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "quotations_admin_manage" on public.quotations;
create policy "quotations_admin_manage" on public.quotations for all to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "quotations_customer_accept" on public.quotations;
create policy "quotations_customer_accept" on public.quotations for update to authenticated
using (customer_id = (select auth.uid()) and status = 'sent')
with check (customer_id = (select auth.uid()) and status in ('accepted','rejected'));

drop policy if exists "orders_owner_or_admin_read" on public.orders;
create policy "orders_owner_or_admin_read" on public.orders for select to authenticated
using (customer_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "orders_admin_manage" on public.orders;
create policy "orders_admin_manage" on public.orders for all to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "payments_owner_or_admin_read" on public.payment_submissions;
create policy "payments_owner_or_admin_read" on public.payment_submissions for select to authenticated
using (customer_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists "payments_owner_insert" on public.payment_submissions;
create policy "payments_owner_insert" on public.payment_submissions for insert to authenticated
with check (customer_id = (select auth.uid()));
drop policy if exists "payments_admin_update" on public.payment_submissions;
create policy "payments_admin_update" on public.payment_submissions for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "notifications_owner_read" on public.notifications;
create policy "notifications_owner_read" on public.notifications for select to authenticated
using (user_id = (select auth.uid()));
drop policy if exists "notifications_owner_update" on public.notifications;
create policy "notifications_owner_update" on public.notifications for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read" on public.site_settings for select to anon, authenticated using (true);
drop policy if exists "site_settings_admin_manage" on public.site_settings;
create policy "site_settings_admin_manage" on public.site_settings for all to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));

grant select on public.categories, public.products, public.site_settings to anon, authenticated;
grant select, insert, update, delete on public.wishlist to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.product_inquiries to authenticated;
grant select, insert, update on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, update on public.quotations to authenticated;
grant select, insert, update on public.orders to authenticated;
grant select, insert, update on public.payment_submissions to authenticated;
grant select, update on public.notifications to authenticated;
