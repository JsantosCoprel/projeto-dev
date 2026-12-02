-- ============================================================================
-- Coprel Kanban P1 — times expansíveis + quadros/listas/cards
-- Aplicar no SQL Editor do Supabase (projeto phjyvehijcitpkezvzvg)
-- ============================================================================

create extension if not exists "pgcrypto";

-- Reusa set_updated_at se já existir da migration anterior
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Times
-- ----------------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  slug text not null unique,
  descricao text,
  cor text default '#1b1464',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  unique (team_id, profile_id)
);

create index if not exists team_members_profile_idx on public.team_members (profile_id);
create index if not exists team_members_team_idx on public.team_members (team_id);

-- ----------------------------------------------------------------------------
-- Quadros / listas / cards
-- ----------------------------------------------------------------------------
create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  nome text not null,
  descricao text,
  background text default 'navy',
  created_by uuid references auth.users(id) on delete set null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists boards_team_idx on public.boards (team_id) where archived = false;

create table if not exists public.board_lists (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  nome text not null,
  posicao numeric not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists board_lists_board_pos_idx
  on public.board_lists (board_id, posicao)
  where archived = false;

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  list_id uuid not null references public.board_lists(id) on delete cascade,
  titulo text not null,
  descricao text,
  posicao numeric not null default 0,
  due_at timestamptz,
  start_at timestamptz,
  cover_url text,
  archived boolean not null default false,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cards_list_pos_idx
  on public.cards (list_id, posicao)
  where archived = false;
create index if not exists cards_board_idx on public.cards (board_id) where archived = false;

create table if not exists public.card_members (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (card_id, profile_id)
);

-- Triggers updated_at
drop trigger if exists set_updated_at on public.teams;
create trigger set_updated_at before update on public.teams
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.boards;
create trigger set_updated_at before update on public.boards
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.board_lists;
create trigger set_updated_at before update on public.board_lists
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.cards;
create trigger set_updated_at before update on public.cards
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Helpers RLS
-- ----------------------------------------------------------------------------
create or replace function public.is_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id and tm.profile_id = auth.uid()
  );
$$;

create or replace function public.is_team_admin(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id and tm.profile_id = auth.uid() and tm.role = 'admin'
  );
$$;

create or replace function public.can_access_board(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.boards b
    join public.team_members tm on tm.team_id = b.team_id
    where b.id = p_board_id and tm.profile_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.boards enable row level security;
alter table public.board_lists enable row level security;
alter table public.cards enable row level security;
alter table public.card_members enable row level security;

-- Teams: membros veem o time; qualquer autenticado pode criar; update/delete admin
drop policy if exists "teams_select_member" on public.teams;
create policy "teams_select_member" on public.teams
  for select to authenticated
  using (public.is_team_member(id) or created_by = auth.uid());

drop policy if exists "teams_insert_authenticated" on public.teams;
create policy "teams_insert_authenticated" on public.teams
  for insert to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "teams_update_admin" on public.teams;
create policy "teams_update_admin" on public.teams
  for update to authenticated
  using (public.is_team_admin(id));

drop policy if exists "teams_delete_admin" on public.teams;
create policy "teams_delete_admin" on public.teams
  for delete to authenticated
  using (public.is_team_admin(id));

-- Team members
drop policy if exists "team_members_select" on public.team_members;
create policy "team_members_select" on public.team_members
  for select to authenticated
  using (public.is_team_member(team_id));

drop policy if exists "team_members_insert_admin_or_self_on_create" on public.team_members;
create policy "team_members_insert_admin_or_self_on_create" on public.team_members
  for insert to authenticated
  with check (
    public.is_team_admin(team_id)
    or (
      profile_id = auth.uid()
      and exists (
        select 1 from public.teams t
        where t.id = team_id and t.created_by = auth.uid()
      )
    )
  );

drop policy if exists "team_members_update_admin" on public.team_members;
create policy "team_members_update_admin" on public.team_members
  for update to authenticated
  using (public.is_team_admin(team_id));

drop policy if exists "team_members_delete_admin_or_self" on public.team_members;
create policy "team_members_delete_admin_or_self" on public.team_members
  for delete to authenticated
  using (public.is_team_admin(team_id) or profile_id = auth.uid());

-- Boards: membros do time
drop policy if exists "boards_select_team" on public.boards;
create policy "boards_select_team" on public.boards
  for select to authenticated
  using (public.is_team_member(team_id));

drop policy if exists "boards_insert_team_member" on public.boards;
create policy "boards_insert_team_member" on public.boards
  for insert to authenticated
  with check (public.is_team_member(team_id) and created_by = auth.uid());

drop policy if exists "boards_update_team_member" on public.boards;
create policy "boards_update_team_member" on public.boards
  for update to authenticated
  using (public.is_team_member(team_id));

drop policy if exists "boards_delete_team_member" on public.boards;
create policy "boards_delete_team_member" on public.boards
  for delete to authenticated
  using (public.is_team_member(team_id));

-- Lists
drop policy if exists "board_lists_all_access" on public.board_lists;
create policy "board_lists_all_access" on public.board_lists
  for all to authenticated
  using (public.can_access_board(board_id))
  with check (public.can_access_board(board_id));

-- Cards
drop policy if exists "cards_all_access" on public.cards;
create policy "cards_all_access" on public.cards
  for all to authenticated
  using (public.can_access_board(board_id))
  with check (public.can_access_board(board_id));

-- Card members
drop policy if exists "card_members_all_access" on public.card_members;
create policy "card_members_all_access" on public.card_members
  for all to authenticated
  using (
    exists (
      select 1 from public.cards c
      where c.id = card_id and public.can_access_board(c.board_id)
    )
  )
  with check (
    exists (
      select 1 from public.cards c
      where c.id = card_id and public.can_access_board(c.board_id)
    )
  );

-- ----------------------------------------------------------------------------
-- Seed times padrão (Comunicação + Marketing) — idempotente
-- ----------------------------------------------------------------------------
insert into public.teams (id, nome, slug, descricao, cor)
values
  ('a1000000-0000-4000-8000-000000000001', 'Comunicação', 'comunicacao', 'Time de comunicação institucional e canais', '#1b1464'),
  ('a1000000-0000-4000-8000-000000000002', 'Marketing', 'marketing', 'Time de marketing orgânico e campanhas', '#2b2296')
on conflict (slug) do nothing;

-- Ao criar time, o criador vira admin automaticamente (trigger)
create or replace function public.handle_new_team()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is not null then
    insert into public.team_members (team_id, profile_id, role)
    values (new.id, new.created_by, 'admin')
    on conflict (team_id, profile_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_team_created on public.teams;
create trigger on_team_created
  after insert on public.teams
  for each row execute function public.handle_new_team();

-- Ao criar quadro, cria listas padrão
create or replace function public.handle_new_board_lists()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.board_lists (board_id, nome, posicao) values
    (new.id, 'Backlog', 1000),
    (new.id, 'Em andamento', 2000),
    (new.id, 'Revisão', 3000),
    (new.id, 'Concluído', 4000);
  return new;
end;
$$;

drop trigger if exists on_board_created_lists on public.boards;
create trigger on_board_created_lists
  after insert on public.boards
  for each row execute function public.handle_new_board_lists();

-- Bootstrap: todos os profiles atuais entram como admin nos times seed
insert into public.team_members (team_id, profile_id, role)
select t.id, p.id, 'admin'
from public.teams t
cross join public.profiles p
where t.slug in ('comunicacao', 'marketing')
on conflict (team_id, profile_id) do nothing;

-- Diretório de perfis para convites/responsáveis (policies RLS são OR)
drop policy if exists "profiles_select_team_directory" on public.profiles;
create policy "profiles_select_team_directory" on public.profiles
  for select to authenticated
  using (true);
