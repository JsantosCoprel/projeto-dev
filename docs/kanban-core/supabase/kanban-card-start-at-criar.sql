-- ============================================================================
-- Quadros — início da demanda na hora de criar o card
-- start_at = agora se o insert não informar (criar no quadro, demanda_criar_card, etc.)
-- Aplicar no SQL Editor.
-- ============================================================================

create or replace function public.cards_default_start_at()
returns trigger
language plpgsql
as $$
begin
  if new.start_at is null then
    new.start_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists cards_default_start_at on public.cards;
create trigger cards_default_start_at
before insert on public.cards
for each row
execute function public.cards_default_start_at();
