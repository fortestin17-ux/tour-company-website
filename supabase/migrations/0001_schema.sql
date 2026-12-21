-- =========================================================================
-- SAMPLE TOURS – database schema (Supabase / Postgres)
-- Run once: Supabase dashboard → SQL editor → paste → Run
--           (or `node scripts/supabase-setup.mjs`, which runs it for you).
--
-- Every object is prefixed tour_ so the homepage data stays independent: it can
-- live in its own project (recommended) or next to other apps' tables without
-- touching them. Safe to re-run.
--
-- Security model
--   profiles     each user reads their own row; `role` can only be changed with SQL
--   site_config  everyone reads (it is the public website content); only admins
--                write, and only through merge_site_config()
--   bookings     customers read their own; admins read all; rows are created and
--                updated only by Edge Functions (service role), never by browsers
--   storage      bucket `site-assets` is public-read, admin-write
-- =========================================================================

create extension if not exists pgcrypto;

/* ---------------- profiles ---------------- */
create table if not exists public.tour_profiles (
  id          uuid primary key references auth.users on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'customer' check (role in ('customer', 'admin')),
  created_at  timestamptz not null default now()
);
alter table public.tour_profiles enable row level security;
drop policy if exists "tour_profiles: read own" on public.tour_profiles;
create policy "tour_profiles: read own" on public.tour_profiles for select using (auth.uid() = id);

create or replace function public.tour_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.tour_profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists tour_on_auth_user_created on auth.users;
create trigger tour_on_auth_user_created after insert on auth.users
  for each row execute function public.tour_handle_new_user();

create or replace function public.tour_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tour_profiles where id = auth.uid() and role = 'admin');
$$;
grant execute on function public.tour_is_admin() to anon, authenticated;

/* ---------------- site_config (admin-editable website content) ---------------- */
create table if not exists public.tour_site_config (
  id          int primary key default 1 check (id = 1),
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
insert into public.tour_site_config (id) values (1) on conflict (id) do nothing;
alter table public.tour_site_config enable row level security;
drop policy if exists "tour_site_config: public read" on public.tour_site_config;
create policy "tour_site_config: public read" on public.tour_site_config for select using (true);

-- shallow merge: each top-level key in `patch` replaces the stored one
create or replace function public.tour_merge_site_config(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  if not public.tour_is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.tour_site_config
     set data = data || coalesce(patch, '{}'::jsonb), updated_at = now(), updated_by = auth.uid()
   where id = 1
  returning data into result;
  return result;
end $$;
revoke all on function public.tour_merge_site_config(jsonb) from public, anon;
grant execute on function public.tour_merge_site_config(jsonb) to authenticated;

/* ---------------- bookings ---------------- */
-- one sequence shared by A (airport) / P (private tour) / C (cab): #10280001A, #10280002C …
create sequence if not exists public.tour_booking_seq start 10280001;

create table if not exists public.tour_bookings (
  id                uuid primary key default gen_random_uuid(),
  booking_no        text unique,
  svc               text not null check (svc in ('airport', 'tour', 'cab')),
  status            text not null default 'awaiting_payment'
                    check (status in ('awaiting_payment', 'pending', 'confirmed', 'cancelled', 'refunded', 'payment_failed')),
  user_id           uuid not null references auth.users on delete restrict,
  email             text not null,
  lang              text not null default 'en',
  service_date      date not null,
  service_time      time not null,
  pax               int not null,
  bags              int not null,
  vehicle_id        text not null,
  vehicle_name      text not null,
  pay_method        text not null,
  amount_aud        numeric(10, 2) not null,
  onsite_text       text not null,
  points            int not null default 0,
  details           jsonb not null default '{}'::jsonb,   -- from/to/city/hours/pickup/dropoff/country/contact
  provider          text not null default 'stripe',
  provider_session  text,
  provider_payment  text,
  email_type        text,
  email_sent_at     timestamptz,
  created_at        timestamptz not null default now(),
  paid_at           timestamptz
);
create index if not exists tour_bookings_user_idx on public.tour_bookings (user_id, created_at desc);
create index if not exists tour_bookings_status_idx on public.tour_bookings (status, created_at desc);
alter table public.tour_bookings enable row level security;
drop policy if exists "tour_bookings: customer reads own" on public.tour_bookings;
create policy "tour_bookings: customer reads own" on public.tour_bookings for select using (auth.uid() = user_id);
drop policy if exists "tour_bookings: admin reads all" on public.tour_bookings;
create policy "tour_bookings: admin reads all" on public.tour_bookings for select using (public.tour_is_admin());

-- Called by the payment webhook. Idempotent: a booking is numbered exactly once,
-- no matter how many times the provider retries the event.
create or replace function public.tour_finalize_booking(p_id uuid, p_status text, p_payment text) returns public.tour_bookings
language plpgsql security definer set search_path = public as $$
declare b public.tour_bookings;
begin
  select * into b from public.tour_bookings where id = p_id for update;
  if not found then return null; end if;
  if b.booking_no is not null then return b; end if;
  update public.tour_bookings
     set status = p_status,
         booking_no = '#' || nextval('public.tour_booking_seq') || case svc when 'airport' then 'A' when 'tour' then 'P' else 'C' end,
         provider_payment = p_payment,
         paid_at = now()
   where id = p_id
  returning * into b;
  return b;
end $$;
revoke all on function public.tour_finalize_booking(uuid, text, text) from public, anon, authenticated;

/* ---------------- storage: admin uploads (photos, hero videos) ---------------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tour-site-assets', 'tour-site-assets', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;

drop policy if exists "tour-site-assets: public read" on storage.objects;
create policy "tour-site-assets: public read" on storage.objects for select using (bucket_id = 'tour-site-assets');
drop policy if exists "tour-site-assets: admin insert" on storage.objects;
create policy "tour-site-assets: admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'tour-site-assets' and public.tour_is_admin());
drop policy if exists "tour-site-assets: admin update" on storage.objects;
create policy "tour-site-assets: admin update" on storage.objects for update to authenticated using (bucket_id = 'tour-site-assets' and public.tour_is_admin());
drop policy if exists "tour-site-assets: admin delete" on storage.objects;
create policy "tour-site-assets: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'tour-site-assets' and public.tour_is_admin());

/* ---------------- realtime: admin preview refreshes the moment settings are saved ---------------- */
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tour_site_config') then
    alter publication supabase_realtime add table public.tour_site_config;
  end if;
end $$;

/* ---------------- admin accounts ---------------- */
-- Make an existing account admin (it must have signed in once, by Google or email):
--   select tour_make_admin('admin@example.com');
create or replace function public.tour_make_admin(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then return 'no account with that email - sign in on the site once first'; end if;
  insert into public.tour_profiles (id, email, role) values (uid, p_email, 'admin')
  on conflict (id) do update set role = 'admin';
  return 'ok: ' || p_email || ' is now admin';
end $$;
revoke all on function public.tour_make_admin(text) from public, anon, authenticated;

/* ---------------- secrets (Stripe keys etc., set from admin → Payments) ----------------
   Deliberately has NO row-level-security policy: that means no browser can ever read it,
   not even an admin's. Only the Edge Functions (service role) read the values; admins
   write them through tour_set_secret() and see only a masked hint. */
create table if not exists public.tour_secrets (
  name        text primary key,
  value       text not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
alter table public.tour_secrets enable row level security;

create or replace function public.tour_set_secret(p_name text, p_value text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.tour_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_name not in ('stripe_secret_key','stripe_webhook_secret','stripe_publishable_key','resend_api_key','email_from','anthropic_api_key','paypal_client_id','paypal_client_secret') then
    raise exception 'unknown secret %', p_name using errcode = '22023';
  end if;
  if coalesce(p_value, '') = '' then
    delete from public.tour_secrets where name = p_name;
    return 'cleared';
  end if;
  insert into public.tour_secrets (name, value, updated_by) values (p_name, p_value, auth.uid())
  on conflict (name) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return 'saved';
end $$;
revoke all on function public.tour_set_secret(text, text) from public, anon;
grant execute on function public.tour_set_secret(text, text) to authenticated;

-- What the admin screen shows: which keys are set, when, and the last 4 characters only.
create or replace function public.tour_secret_status()
returns table (name text, hint text, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.tour_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select s.name, '••••' || right(s.value, 4), s.updated_at from public.tour_secrets s order by s.name;
end $$;
revoke all on function public.tour_secret_status() from public, anon;
grant execute on function public.tour_secret_status() to authenticated;

/* ---------------- staff & roles (admin → Staff) ----------------
   An admin registers a staff member's e-mail (the address they sign in with – e-mail/password
   or Google) with a role: staff / manager / admin. Admins see every admin tab; staff and managers
   see only the tabs the admin ticked for their role (site config ROLE_TABS) and can use those
   tabs fully. The rules below are enforced here in the database, not just hidden in the page. */
create table if not exists public.tour_staff (
  email       text primary key check (email = lower(email)),
  role        text not null check (role in ('staff', 'manager', 'admin')),
  created_at  timestamptz not null default now(),
  created_by  uuid
);
alter table public.tour_staff enable row level security;   -- no policies: only the functions below touch it

-- earlier admins (tour_make_admin) become registered admins
insert into public.tour_staff (email, role)
select lower(p.email), 'admin' from public.tour_profiles p where p.role = 'admin' and p.email is not null
on conflict (email) do nothing;

create or replace function public.tour_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.role from public.tour_staff s where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))),
    'customer');
$$;
grant execute on function public.tour_role() to anon, authenticated;

create or replace function public.tour_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.tour_role() = 'admin';
$$;

create or replace function public.tour_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.tour_role() in ('staff', 'manager', 'admin');
$$;
grant execute on function public.tour_is_staff() to anon, authenticated;

-- may the caller use admin tab p_tab?
create or replace function public.tour_can(p_tab text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := public.tour_role(); tabs jsonb;
begin
  if r = 'admin' then return true; end if;
  if r not in ('staff', 'manager') then return false; end if;
  select c.data -> 'ROLE_TABS' -> r into tabs from public.tour_site_config c where c.id = 1;
  return coalesce(jsonb_typeof(tabs) = 'array' and tabs ? p_tab, false);
end $$;
grant execute on function public.tour_can(text) to anon, authenticated;

-- every config key belongs to an admin tab; staff may only change keys of their tabs
create or replace function public.tour_merge_site_config(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb; cur jsonb; k text; sub text; tab text;
begin
  if not public.tour_is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not public.tour_is_admin() then
    select data into cur from public.tour_site_config where id = 1;
    for k in select jsonb_object_keys(coalesce(patch, '{}'::jsonb)) loop
      if k = 'SETTINGS_OVERRIDES' then
        for sub in
          select x from jsonb_object_keys(case when jsonb_typeof(patch -> k) = 'object' then patch -> k else '{}'::jsonb end) x
          union select x from jsonb_object_keys(case when jsonb_typeof(cur -> k) = 'object' then cur -> k else '{}'::jsonb end) x
        loop
          if (patch -> k -> sub) is distinct from (cur -> k -> sub) then
            tab := case sub when 'company' then 'contact' when 'messengers' then 'links' when 'social' then 'links'
                            when 'affiliate' then 'affiliates' when 'guests' then 'homestats' when 'stats' then 'homestats'
                            when 'vehicles' then 'vehicles' when 'currencies' then 'currencies' end;
            if tab is null or not public.tour_can(tab) then raise exception 'forbidden: %', sub using errcode = '42501'; end if;
          end if;
        end loop;
      else
        tab := case k when 'I18N_OVERRIDES' then 'content' when 'BRAND_LOGO' then 'brand' when 'BRAND_COMPANY' then 'brand'
                      when 'BRAND_SYSTEM' then 'brand' when 'BRAND_TAGLINE' then 'brand' when 'FONT' then 'font'
                      when 'ADMIN_NOTICE' then 'notice' when 'IMAGE_OVERRIDES' then 'images' when 'PRICES' then 'prices'
                      when 'EMAIL_TEMPLATES' then 'emails' when 'PAYMENTS' then 'payments' when 'TOUR_HOURS' then 'booking'
                      when 'SOCIAL_LINKS' then 'links' when 'FX_MODE' then 'currencies' when 'VEHICLES' then 'vehicles'
                      when 'SOUND_SETTINGS' then 'notifications' end;
        if tab is null or not public.tour_can(tab) then raise exception 'forbidden: %', k using errcode = '42501'; end if;
      end if;
    end loop;
  end if;
  update public.tour_site_config
     set data = data || coalesce(patch, '{}'::jsonb), updated_at = now(), updated_by = auth.uid()
   where id = 1
  returning data into result;
  return result;
end $$;
revoke all on function public.tour_merge_site_config(jsonb) from public, anon;
grant execute on function public.tour_merge_site_config(jsonb) to authenticated;

-- bookings: anyone given the Bookings tab may read them
drop policy if exists "tour_bookings: admin reads all" on public.tour_bookings;
drop policy if exists "tour_bookings: staff with Bookings tab read all" on public.tour_bookings;
create policy "tour_bookings: staff with Bookings tab read all" on public.tour_bookings for select using (public.tour_can('bookings'));

-- uploads: Images and Vehicles tabs
drop policy if exists "tour-site-assets: admin insert" on storage.objects;
create policy "tour-site-assets: admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'tour-site-assets' and (public.tour_can('images') or public.tour_can('vehicles')));
drop policy if exists "tour-site-assets: admin update" on storage.objects;
create policy "tour-site-assets: admin update" on storage.objects for update to authenticated
  using (bucket_id = 'tour-site-assets' and (public.tour_can('images') or public.tour_can('vehicles')));

-- admin → Staff: list / add / change / remove
create or replace function public.tour_staff_list()
returns table (email text, role text, created_at timestamptz, has_account boolean, last_sign_in timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tour_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select s.email, s.role, s.created_at, (u.id is not null), u.last_sign_in_at
      from public.tour_staff s left join auth.users u on lower(u.email) = s.email
     order by case s.role when 'admin' then 0 when 'manager' then 1 else 2 end, s.email;
end $$;
revoke all on function public.tour_staff_list() from public, anon;
grant execute on function public.tour_staff_list() to authenticated;

create or replace function public.tour_staff_set(p_email text, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.tour_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email' using errcode = '22023'; end if;
  -- never lock everyone out: the last admin cannot be removed or demoted
  if (coalesce(p_role, '') <> 'admin')
     and exists (select 1 from public.tour_staff where email = e and role = 'admin')
     and (select count(*) from public.tour_staff where role = 'admin') <= 1 then
    raise exception 'last admin' using errcode = '22023';
  end if;
  if coalesce(p_role, '') = '' then
    delete from public.tour_staff where email = e;
    return 'removed';
  end if;
  if p_role not in ('staff', 'manager', 'admin') then raise exception 'invalid role' using errcode = '22023'; end if;
  insert into public.tour_staff (email, role, created_by) values (e, p_role, auth.uid())
  on conflict (email) do update set role = excluded.role;
  return 'saved';
end $$;
revoke all on function public.tour_staff_set(text, text) from public, anon;
grant execute on function public.tour_staff_set(text, text) to authenticated;

-- SQL-editor helper kept for first-time setup: also registers the address as admin
create or replace function public.tour_make_admin(p_email text) returns text
language plpgsql security definer set search_path = public as $$
begin
  insert into public.tour_staff (email, role) values (lower(trim(p_email)), 'admin')
  on conflict (email) do update set role = 'admin';
  return 'ok: ' || p_email || ' is admin (signs in with this e-mail or its Google account)';
end $$;
revoke all on function public.tour_make_admin(text) from public, anon, authenticated;

/* ---------------- customer contact events → admin alerts (admin → Notifications) ----------------
   kind: contact (contact form) · partner (Partner With Us) · chat (a messenger button was tapped)
         · newsletter (sign-up). Visitors may only insert; staff read them in the admin. */
create table if not exists public.tour_inquiries (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('contact', 'partner', 'chat', 'newsletter')),
  name        text check (char_length(name) <= 120),
  email       text check (char_length(email) <= 200),
  message     text check (char_length(message) <= 4000),
  details     jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 4000),
  lang        text check (char_length(lang) <= 5),
  user_id     uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists tour_inquiries_created_idx on public.tour_inquiries (created_at desc);
alter table public.tour_inquiries enable row level security;
drop policy if exists "tour_inquiries: anyone can send" on public.tour_inquiries;
create policy "tour_inquiries: anyone can send" on public.tour_inquiries for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
drop policy if exists "tour_inquiries: staff read" on public.tour_inquiries;
create policy "tour_inquiries: staff read" on public.tour_inquiries for select using (public.tour_can('notifications'));
grant insert on public.tour_inquiries to anon, authenticated;
grant select on public.tour_inquiries to authenticated;

-- live alerts in the admin
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tour_inquiries') then
    alter publication supabase_realtime add table public.tour_inquiries;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tour_bookings') then
    alter publication supabase_realtime add table public.tour_bookings;
  end if;
end $$;
