-- ============================================================================
-- Compartilhar cartão (só aviso) — tipo notifications.card_shared
-- Depende de: notifications-canonical.sql (tipos planejamento + trilha já no live)
--
-- Compartilhar NÃO adiciona em card_members. Destinatário abre o cartão e decide
-- se só olha ou se entra na tarefa ("Atribuir a mim" / Membros).
--
-- ⚠️ Recria o CHECK de notifications.type com TODOS os tipos do canônico
--    (planejamento + trilha) + card_shared.
--    NÃO reaplicar notifications-canonical.sql depois sem incluir card_shared.
-- ============================================================================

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
      'fluxo_item_atrasado'
    )
  );

notify pgrst, 'reload schema';
