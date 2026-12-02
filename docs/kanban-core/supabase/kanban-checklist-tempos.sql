-- ============================================================================
-- Checklist: responsável + início/fim + tempos de processo
-- Depende de: supabase/kanban-card-detail.sql
-- Rodar no SQL Editor do Supabase
-- ============================================================================

alter table public.card_checklist_items
  add column if not exists assignee_id uuid references public.profiles(id) on delete set null,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz;

create index if not exists card_checklist_items_assignee_idx
  on public.card_checklist_items (assignee_id)
  where assignee_id is not null and concluido = false;

create index if not exists card_checklist_items_tempos_idx
  on public.card_checklist_items (started_at, completed_at)
  where started_at is not null;

-- Ao marcar concluído sem completed_at, preenche; ao reabrir, limpa.
create or replace function public.sync_checklist_item_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.concluido is true and (old.concluido is distinct from true) then
    if new.completed_at is null then
      new.completed_at := now();
    end if;
    if new.started_at is null then
      new.started_at := coalesce(old.started_at, now());
    end if;
  elsif new.concluido is false and old.concluido is true then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_checklist_item_completed_at on public.card_checklist_items;
create trigger sync_checklist_item_completed_at
  before update of concluido on public.card_checklist_items
  for each row execute function public.sync_checklist_item_completed_at();

-- Visão para o painel admin (RLS das tabelas base se aplica via security_invoker)
create or replace view public.vw_checklist_tempos
with (security_invoker = true)
as
select
  i.id as item_id,
  i.titulo as item_titulo,
  i.assignee_id,
  i.started_at,
  i.completed_at,
  i.concluido,
  i.posicao as item_posicao,
  cl.id as checklist_id,
  cl.titulo as checklist_titulo,
  cl.posicao as checklist_posicao,
  c.id as card_id,
  c.titulo as card_titulo,
  c.board_id,
  c.start_at as card_start_at,
  c.completed_at as card_completed_at,
  c.due_at as card_due_at,
  b.nome as board_nome,
  b.team_id,
  t.nome as team_nome,
  p.nome as assignee_nome,
  p.email as assignee_email,
  p.avatar_url as assignee_avatar
from public.card_checklist_items i
join public.card_checklists cl on cl.id = i.checklist_id
join public.cards c on c.id = cl.card_id
join public.boards b on b.id = c.board_id
left join public.teams t on t.id = b.team_id
left join public.profiles p on p.id = i.assignee_id;

grant select on public.vw_checklist_tempos to authenticated;
