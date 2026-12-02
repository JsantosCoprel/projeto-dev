-- ============================================================================
-- Respostas a comentários do quadro (parent_id) + notificação comment_reply
-- Depende de: kanban-card-detail.sql + notifications-canonical.sql
--   (+ planejamento-notificacoes.sql se já aplicado — esta lista inclui os tipos de planejamento)
--
-- ⚠️ Aplica DEPOIS do canônico vigente. NÃO reaplicar notifications-canonical.sql
--    depois sem incluir 'comment_reply' (senão o CHECK regressa e o insert quebra).
-- ============================================================================

-- Threading de 1 nível: resposta aponta para o comentário raiz (ou pai imediato).
alter table public.card_comments
  add column if not exists parent_id uuid references public.card_comments(id) on delete set null;

create index if not exists card_comments_parent_idx
  on public.card_comments (card_id, parent_id, created_at);

-- Estende CHECK com todos os tipos atuais + comment_reply
alter table public.notifications drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check check (
    type in (
      'mention_comment',
      'mention_description',
      'card_member_added',
      'card_shared',
      'checklist_assigned',
      'checklist_ready',
      'demanda_assigned',
      'demanda_message',
      'demanda_concluida',
      'calendario_assigned',
      'calendario_com_designer',
      'calendario_aguardando_aprovacao',
      'calendario_aprovado',
      'calendario_alteracoes',
      'task_help_offer',
      'comunicado_preciso_falar',
      'comunicado_novo',
      'planejamento_tarefa_nova',
      'planejamento_tarefa_assumida',
      'trilha_painel_urgente',
      'trilha_dia_mention',
      'fluxo_item_atrasado',
      'comment_reply'
    )
  );

notify pgrst, 'reload schema';
