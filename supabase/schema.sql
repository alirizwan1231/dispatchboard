-- DispatchBoard — complete Supabase schema
-- Run this once in the Supabase SQL editor (project: dispatchboard).
-- It is idempotent: running it again does not error and does not wipe data.
--
-- Design note: the board is a dispatch DESK that manages MANY carrier
-- companies on one whiteboard, so the tenant is a "workspace" (the desk).
-- Carrier companies, trucks, drivers, loads and documents all live inside
-- a workspace, and Row Level Security only lets workspace members touch
-- their own workspace's data.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  default_workspace_id uuid references public.workspaces (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'dispatcher' check (role in ('admin', 'dispatcher')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  mc text not null default '',
  dot text not null default '',
  color text not null default '#E64A2E',
  city text not null default '',
  dispatch_fee_pct numeric not null default 6 check (dispatch_fee_pct >= 0 and dispatch_fee_pct <= 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trucks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  unit text not null,
  equipment text not null default 'Dry Van'
    check (equipment in ('Dry Van', 'Reefer', 'Flatbed', 'Box Truck', 'Power Only', 'Step Deck')),
  status text not null default 'available' check (status in ('available', 'on_load', 'maintenance')),
  location text not null default '',
  year int not null default 2022,
  make text not null default '',
  insurance_expiry date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  truck_id uuid references public.trucks (id) on delete set null,
  name text not null,
  initials text not null default '',
  phone text not null default '',
  status text not null default 'available'
    check (status in ('driving', 'available', 'home_time', 'off_duty')),
  home_base text not null default '',
  cdl_expiry date,
  medical_expiry date,
  rating numeric not null default 5 check (rating >= 0 and rating <= 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  driver_id uuid references public.drivers (id) on delete set null,
  truck_id uuid references public.trucks (id) on delete set null,
  ref text not null,
  origin text not null,
  destination text not null,
  pickup_date date not null,
  pickup_time text not null default '08:00',
  delivery_date date,
  rate numeric not null default 0 check (rate >= 0),
  miles numeric not null default 0 check (miles >= 0),
  broker text not null default '',
  broker_contact text not null default '',
  equipment text not null default 'Dry Van',
  status text not null default 'pending'
    check (status in ('booked', 'in_transit', 'delivered', 'pending', 'issue')),
  weight text not null default '',
  commodity text not null default '',
  notes text not null default '',
  docs jsonb not null default '[]'::jsonb,
  activity jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  company_id uuid references public.companies (id) on delete set null,
  name text not null,
  kind text not null default 'BOL'
    check (kind in ('Rate Confirmation', 'BOL', 'POD', 'Insurance', 'W9', 'CDL', 'Medical Card')),
  owner text not null default '',
  status text not null default 'pending'
    check (status in ('verified', 'pending', 'expiring', 'missing')),
  expires date,
  size text not null default '—',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- indexes
create index if not exists idx_members_user on public.workspace_members (user_id);
create index if not exists idx_companies_workspace on public.companies (workspace_id);
create index if not exists idx_trucks_workspace on public.trucks (workspace_id);
create index if not exists idx_trucks_company on public.trucks (company_id);
create index if not exists idx_drivers_workspace on public.drivers (workspace_id);
create index if not exists idx_drivers_company on public.drivers (company_id);
create index if not exists idx_loads_workspace on public.loads (workspace_id);
create index if not exists idx_loads_company on public.loads (company_id);
create index if not exists idx_loads_driver on public.loads (driver_id);
create index if not exists idx_loads_pickup on public.loads (workspace_id, pickup_date);
create index if not exists idx_documents_workspace on public.documents (workspace_id);

-- ------------------------------------------------------- updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['workspaces','profiles','workspace_members','companies','trucks','drivers','loads','documents']
  loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%I', t, t);
    execute format(
      'create trigger trg_%s_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ------------------------------------------- profile on new auth user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users who signed up before this schema ran.
insert into public.profiles (id, email, full_name)
select id, coalesce(email, ''), coalesce(raw_user_meta_data ->> 'full_name', '')
from auth.users
on conflict (id) do nothing;

-- ------------------------------------------------------------- RLS helpers
-- security definer so policies can check membership without recursion.
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws and user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_admin(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws and user_id = auth.uid() and role = 'admin'
  );
$$;

-- ------------------------------------------------------------------- RLS
alter table public.workspaces enable row level security;
alter table public.profiles enable row level security;
alter table public.workspace_members enable row level security;
alter table public.companies enable row level security;
alter table public.trucks enable row level security;
alter table public.drivers enable row level security;
alter table public.loads enable row level security;
alter table public.documents enable row level security;

-- profiles: your own row only
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- workspaces: members can see, owner/admin can change
drop policy if exists workspaces_select_member on public.workspaces;
create policy workspaces_select_member on public.workspaces
  for select using (public.is_workspace_member(id));
drop policy if exists workspaces_update_admin on public.workspaces;
create policy workspaces_update_admin on public.workspaces
  for update using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));
drop policy if exists workspaces_delete_owner on public.workspaces;
create policy workspaces_delete_owner on public.workspaces
  for delete using (owner_id = auth.uid());
-- (creation goes through create_workspace() below, no direct insert policy)

-- workspace_members: members see the roster, admins manage it
drop policy if exists members_select on public.workspace_members;
create policy members_select on public.workspace_members
  for select using (public.is_workspace_member(workspace_id));
drop policy if exists members_insert_admin on public.workspace_members;
create policy members_insert_admin on public.workspace_members
  for insert with check (public.is_workspace_admin(workspace_id));
drop policy if exists members_update_admin on public.workspace_members;
create policy members_update_admin on public.workspace_members
  for update using (public.is_workspace_admin(workspace_id))
  with check (public.is_workspace_admin(workspace_id));
drop policy if exists members_delete_admin on public.workspace_members;
create policy members_delete_admin on public.workspace_members
  for delete using (public.is_workspace_admin(workspace_id) or user_id = auth.uid());

-- board tables: full CRUD for members of that workspace, nothing for others
do $$
declare
  t text;
begin
  foreach t in array array['companies','trucks','drivers','loads','documents']
  loop
    execute format('drop policy if exists %s_select_member on public.%I', t, t);
    execute format(
      'create policy %s_select_member on public.%I for select
         using (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %s_insert_member on public.%I', t, t);
    execute format(
      'create policy %s_insert_member on public.%I for insert
         with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %s_update_member on public.%I', t, t);
    execute format(
      'create policy %s_update_member on public.%I for update
         using (public.is_workspace_member(workspace_id))
         with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('drop policy if exists %s_delete_member on public.%I', t, t);
    execute format(
      'create policy %s_delete_member on public.%I for delete
         using (public.is_workspace_member(workspace_id))', t, t);
  end loop;
end $$;

-- --------------------------------------- create workspace + admin in one go
create or replace function public.create_workspace(workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  ws_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if coalesce(trim(workspace_name), '') = '' then
    raise exception 'workspace name is required';
  end if;

  insert into public.profiles (id, email)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', ''))
  on conflict (id) do nothing;

  insert into public.workspaces (name, owner_id)
  values (trim(workspace_name), auth.uid())
  returning id into ws_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (ws_id, auth.uid(), 'admin');

  update public.profiles
  set default_workspace_id = ws_id
  where id = auth.uid();

  return ws_id;
end;
$$;

grant execute on function public.create_workspace(text) to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;

-- ---------------------------------------------------------------- realtime
do $$
declare
  t text;
begin
  foreach t in array array['companies','trucks','drivers','loads','documents']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Replica identity full so realtime UPDATE/DELETE payloads carry old rows.
alter table public.companies replica identity full;
alter table public.trucks replica identity full;
alter table public.drivers replica identity full;
alter table public.loads replica identity full;
alter table public.documents replica identity full;

-- ---------------------------------------------------------------- grants
-- RLS policies guard rows, but PostgREST roles also need table privileges.
grant select, insert, update, delete on
  public.workspaces, public.profiles, public.workspace_members,
  public.companies, public.trucks, public.drivers, public.loads, public.documents
to authenticated;
