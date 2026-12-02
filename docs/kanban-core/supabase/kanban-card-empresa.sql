-- ============================================================================
-- Kanban — empresa opcional no cartão
-- Depende de: kanban-p1.sql, empresas.sql
-- Rodar no SQL Editor do Supabase
-- ============================================================================

alter table public.cards
  add column if not exists empresa_id uuid references public.empresas(id) on delete set null;

create index if not exists cards_empresa_idx
  on public.cards (empresa_id)
  where empresa_id is not null;

notify pgrst, 'reload schema';
