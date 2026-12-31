-- Run this entire file in Supabase SQL Editor.
-- After creating your first account, set its profile role to admin using the SQL below.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  category text not null default 'Meals',
  price numeric(12,2) not null check (price >= 0),
  image_url text default '',
  available boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.store_settings (
  id integer primary key default 1 check (id=1),
  business_name text not null default 'Restaurant',
  whatsapp_number text default '',
  delivery_fee numeric(12,2) not null default 0,
  bank_name text default '',
  account_name text default '',
  account_number text default '',
  payment_instructions text default '',
  updated_at timestamptz default now()
);
insert into public.store_settings(id) values(1) on conflict(id) do nothing;
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id),
  customer_name text not null,
  phone text not null,
  delivery_address text not null,
  notes text default '',
  items jsonb not null,
  subtotal numeric(12,2) not null,
  delivery_fee numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  status text not null default 'pending' check(status in ('pending','accepted','preparing','completed','cancelled')),
  payment_method text not null default 'bank_transfer',
  payment_status text not null default 'awaiting_confirmation' check(payment_status in ('awaiting_confirmation','paid','rejected')),
  created_at timestamptz not null default now()
);
create table if not exists public.passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] default '{}',
  created_at timestamptz not null default now()
);

-- Create a profile automatically for every new Auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''));
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.store_settings enable row level security;
alter table public.orders enable row level security;
alter table public.passkeys enable row level security;

create policy "Users read own profile" on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin());
create policy "Users update own basic profile" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid() and role='customer');
create policy "Public can view available products" on public.products for select to anon,authenticated using(available=true or public.is_admin());
create policy "Admins manage products" on public.products for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Public can read store payment details" on public.store_settings for select to anon,authenticated using(true);
create policy "Admins update store settings" on public.store_settings for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Customers read own orders, admins read all" on public.orders for select to authenticated using(customer_id=auth.uid() or public.is_admin());
create policy "Customers create own orders" on public.orders for insert to authenticated with check(customer_id=auth.uid());
create policy "Admins update orders" on public.orders for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Users manage own passkeys" on public.passkeys for select to authenticated using(user_id=auth.uid());
create policy "Users insert own passkeys" on public.passkeys for insert to authenticated with check(user_id=auth.uid());
create policy "Users delete own passkeys" on public.passkeys for delete to authenticated using(user_id=auth.uid());

-- Storage bucket for menu photos.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy "Public reads product photos" on storage.objects for select using(bucket_id='product-images');
create policy "Admins upload product photos" on storage.objects for insert to authenticated
with check(bucket_id='product-images' and public.is_admin());
create policy "Admins update product photos" on storage.objects for update to authenticated
using(bucket_id='product-images' and public.is_admin()) with check(bucket_id='product-images' and public.is_admin());
create policy "Admins delete product photos" on storage.objects for delete to authenticated
using(bucket_id='product-images' and public.is_admin());

-- IMPORTANT: after your first signup, replace the UUID below with your own auth.users id.
-- Find it in Supabase Dashboard > Authentication > Users.
-- update public.profiles set role='admin' where id='YOUR-AUTH-USER-UUID';