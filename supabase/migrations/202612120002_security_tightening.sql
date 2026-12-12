-- Align the initial project schema with the storefront and tighten customer permissions.
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

revoke update on public.profiles from authenticated;
grant update (full_name, phone, country, preferred_currency, preferred_language, updated_at)
  on public.profiles to authenticated;

insert into public.categories(name, slug, sort_order)
values
  ('Soup ingredients','soup-ingredients',1),
  ('Oils & condiments','oils-condiments',2),
  ('Fish & seafood','fish-seafood',3),
  ('Grains & staples','grains-staples',4),
  ('Other foodstuffs','other-foodstuffs',5)
on conflict (slug) do nothing;

-- Remove broad read/insert policies that override the more restrictive policies.
drop policy if exists "categories_public_read" on public.categories;
drop policy if exists "site_settings_public_read" on public.site_settings;
drop policy if exists "payments_owner_insert" on public.payment_submissions;
