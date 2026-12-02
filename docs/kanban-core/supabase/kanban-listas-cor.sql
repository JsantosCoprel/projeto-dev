-- =============================================================================
-- Cor nas etapas oficiais do quadro (estilo Trello)
--
-- Etapas pessoais guardam `cor` no JSON de board_view_prefs (sem migration).
-- Idempotente. Cole no SQL Editor do projeto Coprel e Run.
-- =============================================================================

alter table public.board_lists
  add column if not exists cor text;

comment on column public.board_lists.cor is
  'Cor do cabeçalho da etapa (#hex). Null = estilo padrão do quadro.';

notify pgrst, 'reload schema';
