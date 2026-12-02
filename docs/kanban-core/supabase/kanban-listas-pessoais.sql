-- ============================================================================
-- Etapas pessoais do quadro (por usuário)
-- O cartão permanece na coluna oficial do time; a etapa extra é só visual.
-- ============================================================================

create table if not exists public.board_view_prefs (
  board_id uuid not null references public.boards(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  personal_lists jsonb not null default '[]'::jsonb,
  placements jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (board_id, profile_id)
);

alter table public.board_view_prefs enable row level security;

drop policy if exists "board_view_prefs_own" on public.board_view_prefs;
create policy "board_view_prefs_own" on public.board_view_prefs
  for all to authenticated
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

grant select, insert, update, delete on public.board_view_prefs to authenticated;

comment on table public.board_view_prefs is
  'Colunas e estacionamento pessoais do quadro. O cards.list_id oficial não muda.';
