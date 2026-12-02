-- ============================================================================
-- Kanban — notificação "sua vez" no checklist (próximo responsável)
-- Depende de: kanban-notificacoes.sql
-- ============================================================================

-- Amplia o CHECK de type para incluir checklist_ready
do $$
declare
  cname text;
begin
  select con.conname into cname
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'notifications'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%checklist_assigned%';

  if cname is not null then
    execute format('alter table public.notifications drop constraint %I', cname);
  end if;

  alter table public.notifications
    add constraint notifications_type_check check (
      type in (
        'mention_comment',
        'mention_description',
        'card_member_added',
        'checklist_assigned',
        'checklist_ready'
      )
    );
exception when others then
  raise notice 'notifications type check: %', SQLERRM;
end $$;

notify pgrst, 'reload schema';
