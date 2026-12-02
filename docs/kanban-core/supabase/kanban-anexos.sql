-- ============================================================================
-- Kanban P3 — anexos de cartão + storage
-- Depende de: kanban-p1.sql + kanban-card-detail.sql
-- Rodar no SQL Editor do Supabase
-- ============================================================================

create table if not exists public.card_attachments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  nome text not null,
  url text not null,
  storage_path text,
  mime_type text,
  tamanho bigint,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists card_attachments_card_idx
  on public.card_attachments (card_id, created_at desc);

alter table public.card_attachments enable row level security;

drop policy if exists "card_attachments_all" on public.card_attachments;
create policy "card_attachments_all" on public.card_attachments
  for all to authenticated
  using (public.can_access_card(card_id))
  with check (public.can_access_card(card_id));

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

-- Bucket de anexos (privado — URLs via createSignedUrl)
insert into storage.buckets (id, name, public)
values ('kanban-anexos', 'kanban-anexos', false)
on conflict (id) do update set public = false;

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
