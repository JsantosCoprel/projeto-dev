/** Droppable id for empty/full column card drops (avoids clash with list sortable). */
export function listDropId(listId: string) {
  return `drop:${listId}`;
}

export function isListDropId(id: string): boolean {
  return id.startsWith("drop:");
}

export function parseListDropId(id: string): string | null {
  return id.startsWith("drop:") ? id.slice("drop:".length) : null;
}

/** Sortable id horizontal das colunas oficiais. */
export function listColSortId(listId: string) {
  return `col:${listId}`;
}

export function isListColSortId(id: string): boolean {
  return id.startsWith("col:");
}

export function parseListColSortId(id: string): string | null {
  return id.startsWith("col:") ? id.slice("col:".length) : null;
}

/*
 * `insertIndexFromPointerY` / `dragPointerY` saíram daqui: liam o DOM
 * (querySelector + getBoundingClientRect por card) a cada dragover, ~60x/s.
 * O índice de inserção agora vem de `resolveInsertAt` em BoardKanban, com os
 * rects que o próprio dnd-kit mede.
 */

/** Timestamp do último drop — ignora clique de abrir cartão por 250ms. */
let lastKanbanDragEndAt = 0;

export function markKanbanDragEnded() {
  lastKanbanDragEndAt = Date.now();
}

export function shouldIgnoreKanbanCardOpen(cooldownMs = 250): boolean {
  return Date.now() - lastKanbanDragEndAt < cooldownMs;
}
