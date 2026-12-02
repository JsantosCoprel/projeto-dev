-- ============================================================================
-- Checklist: prazo (due_at) por item — independente de started_at
-- Depende de: supabase/kanban-checklist-tempos.sql
-- Rodar no SQL Editor do Coprel
-- ============================================================================

alter table public.card_checklist_items
  add column if not exists due_at timestamptz;

create index if not exists card_checklist_items_due_idx
  on public.card_checklist_items (due_at)
  where due_at is not null and concluido = false;

comment on column public.card_checklist_items.due_at is
  'Prazo de entrega do item. Separado de started_at (cronômetro ao Iniciar).';

-- Visão admin: inclui prazo + flags de atraso / no prazo
-- DROP necessário: CREATE OR REPLACE não pode inserir/renomear colunas no meio da lista.
drop view if exists public.vw_checklist_tempos;

create view public.vw_checklist_tempos
with (security_invoker = true)
as
select
  i.id as item_id,
  i.titulo as item_titulo,
  i.assignee_id,
  i.started_at,
  i.completed_at,
  i.due_at,
  i.concluido,
  i.posicao as item_posicao,
  (i.due_at is not null and i.concluido = false and i.due_at < now()) as atrasado,
  (
    i.due_at is not null
    and i.completed_at is not null
    and i.completed_at <= i.due_at
  ) as concluiu_no_prazo,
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
