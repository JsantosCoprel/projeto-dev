/** Posições estilo Trello: gaps grandes para reordenar sem renumerar tudo. */
export function midPosition(before?: number | null, after?: number | null): number {
  if (before == null && after == null) return 1000;
  if (before == null) return after! / 2;
  if (after == null) return before + 1000;
  return (before + after) / 2;
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

/** Etapa ativa do cartão, ou a primeira do quadro se a original foi arquivada. */
export function listIdForRestore(
  cardListId: string,
  activeListIds: string[],
): string | null {
  if (activeListIds.includes(cardListId)) return cardListId;
  return activeListIds[0] ?? null;
}
