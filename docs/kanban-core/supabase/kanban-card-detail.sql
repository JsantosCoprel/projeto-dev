-- ============================================================================
-- Kanban P2 — detalhe do cartão (labels, checklists, comentários)
-- Depende de: supabase/kanban-p1.sql
-- Rodar no SQL Editor do Supabase
-- ============================================================================

-- Labels por quadro
create table if not exists public.board_labels (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  nome text not null,
  cor text not null default '#5BA4CF',
  created_at timestamptz not null default now()
);

create index if not exists board_labels_board_idx on public.board_labels (board_id);

create table if not exists public.card_labels (
  card_id uuid not null references public.cards(id) on delete cascade,
  label_id uuid not null references public.board_labels(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (card_id, label_id)
);

create index if not exists card_labels_label_idx on public.card_labels (label_id);

-- Checklists
create table if not exists public.card_checklists (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  titulo text not null default 'Checklist',
  posicao numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists card_checklists_card_idx on public.card_checklists (card_id, posicao);

create table if not exists public.card_checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.card_checklists(id) on delete cascade,
  titulo text not null,
  concluido boolean not null default false,
  posicao numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists card_checklist_items_list_idx
  on public.card_checklist_items (checklist_id, posicao);

-- Comentários
create table if not exists public.card_comments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  corpo text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists card_comments_card_idx
  on public.card_comments (card_id, created_at);

drop trigger if exists set_updated_at on public.card_checklists;
create trigger set_updated_at before update on public.card_checklists
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.card_checklist_items;
create trigger set_updated_at before update on public.card_checklist_items
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.card_comments;
create trigger set_updated_at before update on public.card_comments
  for each row execute function public.set_updated_at();

-- Helpers
create or replace function public.can_access_card(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cards c
    where c.id = p_card_id and public.can_access_board(c.board_id)
  );
$$;

-- RLS
alter table public.board_labels enable row level security;
alter table public.card_labels enable row level security;
alter table public.card_checklists enable row level security;
alter table public.card_checklist_items enable row level security;
alter table public.card_comments enable row level security;

drop policy if exists "board_labels_all" on public.board_labels;
create policy "board_labels_all" on public.board_labels
  for all to authenticated
  using (public.can_access_board(board_id))
  with check (public.can_access_board(board_id));

drop policy if exists "card_labels_all" on public.card_labels;
create policy "card_labels_all" on public.card_labels
  for all to authenticated
  using (public.can_access_card(card_id))
  with check (public.can_access_card(card_id));

drop policy if exists "card_checklists_all" on public.card_checklists;
create policy "card_checklists_all" on public.card_checklists
  for all to authenticated
  using (public.can_access_card(card_id))
  with check (public.can_access_card(card_id));

drop policy if exists "card_checklist_items_all" on public.card_checklist_items;
create policy "card_checklist_items_all" on public.card_checklist_items
  for all to authenticated
  using (
    exists (
      select 1 from public.card_checklists cl
      where cl.id = checklist_id and public.can_access_card(cl.card_id)
    )
  )
  with check (
    exists (
      select 1 from public.card_checklists cl
      where cl.id = checklist_id and public.can_access_card(cl.card_id)
    )
  );

drop policy if exists "card_comments_all" on public.card_comments;
create policy "card_comments_all" on public.card_comments
  for all to authenticated
  using (public.can_access_card(card_id))
  with check (public.can_access_card(card_id) and author_id = auth.uid());

-- Labels padrão ao criar quadro (opcional para novos)
create or replace function public.seed_board_labels()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.board_labels (board_id, nome, cor) values
    (new.id, 'Prioridade', '#EB5A46'),
    (new.id, 'Em andamento', '#F2D600'),
    (new.id, 'Aguardando', '#FF9F1A'),
    (new.id, 'Conteúdo', '#61BD4F'),
    (new.id, 'Design', '#C377E0'),
    (new.id, 'Aprovado', '#00C2E0');
  return new;
end;
$$;

drop trigger if exists seed_board_labels_on_create on public.boards;
create trigger seed_board_labels_on_create
  after insert on public.boards
  for each row execute function public.seed_board_labels();

-- Seed labels em quadros existentes sem labels
insert into public.board_labels (board_id, nome, cor)
select b.id, v.nome, v.cor
from public.boards b
cross join (
  values
    ('Prioridade', '#EB5A46'),
    ('Em andamento', '#F2D600'),
    ('Aguardando', '#FF9F1A'),
    ('Conteúdo', '#61BD4F'),
    ('Design', '#C377E0'),
    ('Aprovado', '#00C2E0')
) as v(nome, cor)
where not exists (
  select 1 from public.board_labels bl where bl.board_id = b.id
);
