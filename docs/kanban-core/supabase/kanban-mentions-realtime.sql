-- =============================================================================
-- Kanban — Realtime no sino para @menções (comentários / checklist / descrição)
-- Projeto: phjyvehijcitpkezvzvg · Cole no SQL Editor e Run (idempotente).
--
-- Garante que `public.notifications` está na publication supabase_realtime
-- para o NotificationsBell receber INSERT sem precisar de F5.
-- =============================================================================

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
  when undefined_object then
    raise notice 'Publication supabase_realtime não encontrada — verifique Realtime no projeto';
  when others then
    -- Já na publication (Postgres varia a mensagem)
    if sqlerrm ilike '%already%member%' or sqlerrm ilike '%already exists%' then
      null;
    else
      raise;
    end if;
end $$;

-- Replica identity FULL ajuda filtros de Realtime em alguns planos
do $$
begin
  alter table public.notifications replica identity full;
exception
  when undefined_table then
    raise notice 'Tabela notifications ausente — rode kanban-notificacoes.sql antes';
  when others then
    raise notice 'replica identity: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
