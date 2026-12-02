-- ============================================================================
-- Kanban — notificações (menções e atribuições)
-- Depende de: kanban-p1.sql, kanban-card-detail.sql, kanban-checklist-tempos.sql
-- Rodar no SQL Editor do Supabase
--
-- Cobre:
--   - @menção num comentário ou na descrição do cartão
--   - adicionado como membro de um cartão
--   - atribuído a um item de checklist
--
-- Se a tabela já existir, ainda rode o bloco Realtime no final para o
-- sino atualizar sem esperar o poll.
-- ============================================================================

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (
    type in ('mention_comment', 'mention_description', 'card_member_added', 'checklist_assigned')
  ),
  card_id uuid not null references public.cards(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  comment_id uuid references public.card_comments(id) on delete cascade,
  preview text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_recipient_idx
  on public.notifications (recipient_id, read_at, created_at desc);

alter table public.notifications enable row level security;

-- Cada um só vê/edita as próprias notificações.
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated
  using (recipient_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

-- Quem dispara a ação (autor do comentário, quem adicionou o membro, etc.)
-- pode inserir a notificação para o destinatário, desde que tenha acesso ao
-- cartão em questão — mesmo padrão de RLS já usado em card_comments etc.
drop policy if exists "notifications_insert_actor" on public.notifications;
create policy "notifications_insert_actor" on public.notifications
  for insert to authenticated
  with check (actor_id = auth.uid() and public.can_access_card(card_id));

-- Realtime no sino (badge atualiza sem esperar o poll de 30s).
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
