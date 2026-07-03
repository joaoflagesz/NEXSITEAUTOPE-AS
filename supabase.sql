-- NEXPARTS CLOUD - SUPABASE SQL COMPLETO
-- Rode este arquivo INTEIRO no Supabase > SQL Editor > Run.
-- Pode rodar mais de uma vez se precisar.

create extension if not exists pgcrypto;

-- =============================
-- TABELAS
-- =============================

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  created_at timestamptz not null default now(),
  unique(org_id, user_id)
);

create table if not exists public.parts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  code text,
  category text,
  brand text,
  car_model text,
  compatibility text,
  year_start int,
  year_end int,
  condition text not null default 'usado',
  status text not null default 'disponivel',
  quantity int not null default 1,
  cost numeric(12,2) not null default 0,
  price numeric(12,2) not null default 0,
  min_price numeric(12,2) not null default 0,
  location text,
  shelf text,
  origin text,
  channels text[] default '{}',
  notes text,
  photo_url text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  part_id uuid references public.parts(id) on delete set null,
  buyer_name text,
  buyer_phone text,
  channel text,
  quantity int not null default 1,
  sale_price numeric(12,2) not null default 0,
  cost_snapshot numeric(12,2) not null default 0,
  profit numeric(12,2) not null default 0,
  notes text,
  sold_by uuid references auth.users(id) on delete set null,
  sold_at timestamptz not null default now()
);

create index if not exists idx_memberships_user on public.memberships(user_id);
create index if not exists idx_memberships_org on public.memberships(org_id);
create index if not exists idx_parts_org on public.parts(org_id);
create index if not exists idx_sales_org on public.sales(org_id);
create index if not exists idx_parts_search on public.parts using gin (to_tsvector('portuguese', coalesce(name,'') || ' ' || coalesce(code,'') || ' ' || coalesce(brand,'') || ' ' || coalesce(car_model,'')));

-- =============================
-- FUNÇÕES AUXILIARES
-- =============================

create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_org_admin(p_org_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org_id and m.user_id = auth.uid() and m.role = 'admin'
  );
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_organizations_updated_at on public.organizations;
create trigger touch_organizations_updated_at
before update on public.organizations
for each row execute function public.touch_updated_at();

drop trigger if exists touch_parts_updated_at on public.parts;
create trigger touch_parts_updated_at
before update on public.parts
for each row execute function public.touch_updated_at();

-- Entrar no estoque por código de convite sem deixar o banco público.
create or replace function public.join_organization_by_invite(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado';
  end if;

  select id into v_org_id
  from public.organizations
  where invite_code = upper(trim(p_invite_code))
  limit 1;

  if v_org_id is null then
    raise exception 'Código de convite não encontrado';
  end if;

  insert into public.memberships (org_id, user_id, role)
  values (v_org_id, auth.uid(), 'member')
  on conflict (org_id, user_id) do nothing;

  return v_org_id;
end;
$$;

grant execute on function public.join_organization_by_invite(text) to authenticated;

-- =============================
-- RLS / SEGURANÇA
-- =============================

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.parts enable row level security;
alter table public.sales enable row level security;

-- Limpa políticas antigas para poder rodar novamente

drop policy if exists "organizations_select_member_or_creator" on public.organizations;
drop policy if exists "organizations_insert_creator" on public.organizations;
drop policy if exists "organizations_update_admin" on public.organizations;
drop policy if exists "organizations_delete_creator" on public.organizations;

create policy "organizations_select_member_or_creator"
on public.organizations for select
to authenticated
using (created_by = auth.uid() or public.is_org_member(id));

create policy "organizations_insert_creator"
on public.organizations for insert
to authenticated
with check (created_by = auth.uid());

create policy "organizations_update_admin"
on public.organizations for update
to authenticated
using (created_by = auth.uid() or public.is_org_admin(id))
with check (created_by = auth.uid() or public.is_org_admin(id));

create policy "organizations_delete_creator"
on public.organizations for delete
to authenticated
using (created_by = auth.uid());

-- Memberships

drop policy if exists "memberships_select_own_or_org" on public.memberships;
drop policy if exists "memberships_insert_creator_self" on public.memberships;
drop policy if exists "memberships_update_admin" on public.memberships;
drop policy if exists "memberships_delete_admin_or_self" on public.memberships;

create policy "memberships_select_own_or_org"
on public.memberships for select
to authenticated
using (user_id = auth.uid() or public.is_org_member(org_id));

create policy "memberships_insert_creator_self"
on public.memberships for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.organizations o
    where o.id = org_id and o.created_by = auth.uid()
  )
);

create policy "memberships_update_admin"
on public.memberships for update
to authenticated
using (public.is_org_admin(org_id))
with check (public.is_org_admin(org_id));

create policy "memberships_delete_admin_or_self"
on public.memberships for delete
to authenticated
using (user_id = auth.uid() or public.is_org_admin(org_id));

-- Parts

drop policy if exists "parts_select_member" on public.parts;
drop policy if exists "parts_insert_member" on public.parts;
drop policy if exists "parts_update_member" on public.parts;
drop policy if exists "parts_delete_member" on public.parts;

create policy "parts_select_member"
on public.parts for select
to authenticated
using (public.is_org_member(org_id));

create policy "parts_insert_member"
on public.parts for insert
to authenticated
with check (public.is_org_member(org_id));

create policy "parts_update_member"
on public.parts for update
to authenticated
using (public.is_org_member(org_id))
with check (public.is_org_member(org_id));

create policy "parts_delete_member"
on public.parts for delete
to authenticated
using (public.is_org_member(org_id));

-- Sales

drop policy if exists "sales_select_member" on public.sales;
drop policy if exists "sales_insert_member" on public.sales;
drop policy if exists "sales_update_member" on public.sales;
drop policy if exists "sales_delete_member" on public.sales;

create policy "sales_select_member"
on public.sales for select
to authenticated
using (public.is_org_member(org_id));

create policy "sales_insert_member"
on public.sales for insert
to authenticated
with check (public.is_org_member(org_id));

create policy "sales_update_member"
on public.sales for update
to authenticated
using (public.is_org_member(org_id))
with check (public.is_org_member(org_id));

create policy "sales_delete_member"
on public.sales for delete
to authenticated
using (public.is_org_member(org_id));

-- =============================
-- STORAGE PARA FOTOS
-- =============================

insert into storage.buckets (id, name, public)
values ('part-photos', 'part-photos', true)
on conflict (id) do update set public = true;

-- Políticas do Storage. Pode rodar novamente.
drop policy if exists "part_photos_public_read" on storage.objects;
drop policy if exists "part_photos_auth_insert" on storage.objects;
drop policy if exists "part_photos_auth_update" on storage.objects;
drop policy if exists "part_photos_auth_delete" on storage.objects;

create policy "part_photos_public_read"
on storage.objects for select
to public
using (bucket_id = 'part-photos');

create policy "part_photos_auth_insert"
on storage.objects for insert
to authenticated
with check (bucket_id = 'part-photos');

create policy "part_photos_auth_update"
on storage.objects for update
to authenticated
using (bucket_id = 'part-photos')
with check (bucket_id = 'part-photos');

create policy "part_photos_auth_delete"
on storage.objects for delete
to authenticated
using (bucket_id = 'part-photos');

-- FIM
