-- ============================================================================
-- Qualquer membro do time pode adicionar/remover membros do time.
-- (Antes: só admin do time / admin do sistema.)
-- Depende de: kanban-p1.sql, teams-admin-only.sql
-- ============================================================================

drop policy if exists "team_members_insert_admins" on public.team_members;
drop policy if exists "team_members_insert_admin_or_self_on_create" on public.team_members;
drop policy if exists "team_members_insert_any_member" on public.team_members;

create policy "team_members_insert_any_member" on public.team_members
  for insert to authenticated
  with check (
    public.is_system_admin()
    or public.is_team_member(team_id)
    or (
      profile_id = auth.uid()
      and exists (
        select 1 from public.teams t
        where t.id = team_id and t.created_by = auth.uid()
      )
    )
  );

drop policy if exists "team_members_delete_admin_or_self" on public.team_members;
drop policy if exists "team_members_delete_any_member" on public.team_members;

create policy "team_members_delete_any_member" on public.team_members
  for delete to authenticated
  using (
    public.is_system_admin()
    or public.is_team_member(team_id)
    or profile_id = auth.uid()
  );

-- Checklist / cartão: reforça que quem acessa o quadro pode actualizar itens
-- (assignee, started_at, completed_at). A policy base já usa can_access_card.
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
