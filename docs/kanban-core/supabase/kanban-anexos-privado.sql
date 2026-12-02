-- ============================================================================
-- Kanban: bucket de anexos privado + policies por cartão
-- Path: {board_id}/{card_id}/{arquivo}
-- Idempotente — rodar no SQL Editor do Supabase após deploy do frontend.
-- ============================================================================

update storage.buckets
set public = false
where id = 'kanban-anexos';

insert into storage.buckets (id, name, public)
values ('kanban-anexos', 'kanban-anexos', false)
on conflict (id) do update set public = false;

-- url legada deixou de ser obrigatória (só storage_path importa)
alter table public.card_attachments
  alter column url drop not null;

-- Path: {board_id}/{card_id}/{arquivo}
create or replace function public.kanban_anexo_path_allowed(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and coalesce(array_length(storage.foldername(p_object_name), 1), 0) >= 2
    and public.can_access_card((storage.foldername(p_object_name))[2]::uuid);
$$;

grant execute on function public.kanban_anexo_path_allowed(text) to authenticated;

drop policy if exists "kanban_anexos_select" on storage.objects;
create policy "kanban_anexos_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'kanban-anexos'
    and public.kanban_anexo_path_allowed(name)
  );

drop policy if exists "kanban_anexos_insert" on storage.objects;
create policy "kanban_anexos_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'kanban-anexos'
    and public.kanban_anexo_path_allowed(name)
  );

drop policy if exists "kanban_anexos_update" on storage.objects;
create policy "kanban_anexos_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'kanban-anexos'
    and public.kanban_anexo_path_allowed(name)
  )
  with check (
    bucket_id = 'kanban-anexos'
    and public.kanban_anexo_path_allowed(name)
  );

drop policy if exists "kanban_anexos_delete" on storage.objects;
create policy "kanban_anexos_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'kanban-anexos'
    and public.kanban_anexo_path_allowed(name)
  );

notify pgrst, 'reload schema';
