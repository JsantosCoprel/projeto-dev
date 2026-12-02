-- ============================================================================
-- Kanban — múltiplas empresas por cartão
-- Depende de: kanban-p1.sql, empresas.sql, kanban-card-empresa.sql
-- Rodar no SQL Editor do Supabase (após kanban-card-empresa.sql)
-- ============================================================================

create table if not exists public.card_empresas (
  card_id uuid not null references public.cards(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (card_id, empresa_id)
);

create index if not exists card_empresas_empresa_idx
  on public.card_empresas (empresa_id);

create index if not exists card_empresas_card_idx
  on public.card_empresas (card_id);

alter table public.card_empresas enable row level security;

drop policy if exists "card_empresas_all" on public.card_empresas;
create policy "card_empresas_all" on public.card_empresas
  for all to authenticated
  using (public.can_access_card(card_id))
  with check (public.can_access_card(card_id));

-- Migra empresa única existente → junção
insert into public.card_empresas (card_id, empresa_id)
select c.id, c.empresa_id
from public.cards c
where c.empresa_id is not null
on conflict do nothing;

-- Mantém cards.empresa_id sincronizado com a “primeira” empresa (compat filtros antigos)
create or replace function public.sync_card_empresa_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card uuid;
  v_first uuid;
begin
  v_card := coalesce(new.card_id, old.card_id);
  select ce.empresa_id into v_first
  from public.card_empresas ce
  where ce.card_id = v_card
  order by ce.created_at asc
  limit 1;

  update public.cards
  set empresa_id = v_first
  where id = v_card
    and empresa_id is distinct from v_first;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_card_empresa_id on public.card_empresas;
create trigger trg_sync_card_empresa_id
  after insert or delete on public.card_empresas
  for each row execute function public.sync_card_empresa_id();

notify pgrst, 'reload schema';
