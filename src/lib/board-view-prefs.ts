/**
 * Visão pessoal do quadro: etapas que só o usuário vê + onde ele "estacionou" cartões nelas.
 * Persistido em localStorage (rápido) e em `board_view_prefs` (sincroniza entre máquinas).
 */
export type PersonalList = { id: string; nome: string; posicao: number; cor?: string | null };
export type Placement = { listId: string; posicao: number };
export type BoardViewPrefs = {
  personalLists: PersonalList[];
  placements: Record<string, Placement>;
};

export const EMPTY_BOARD_VIEW: BoardViewPrefs = { personalLists: [], placements: {} };

const PREFIX = "pessoal:";
const key = (userId: string, boardId: string) => `portal-dev-coprel:board-view:${userId}:${boardId}`;

export function newPersonalListId(): string {
  return `${PREFIX}${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function isPersonalListId(id: string | null | undefined, prefs?: BoardViewPrefs): boolean {
  if (!id) return false;
  if (prefs) return prefs.personalLists.some((l) => l.id === id);
  return id.startsWith(PREFIX);
}

/** Lista onde o cartão aparece para este usuário. */
export function effectiveListId(cardId: string, officialListId: string, prefs: BoardViewPrefs): string {
  const p = prefs.placements[cardId];
  if (p && prefs.personalLists.some((l) => l.id === p.listId)) return p.listId;
  return officialListId;
}

/** Posição do cartão dentro da lista exibida (pessoal usa a posição salva no placement). */
export function posicaoNaLista(cardId: string, officialPos: number, listId: string, prefs: BoardViewPrefs): number {
  const p = prefs.placements[cardId];
  if (p && p.listId === listId) return p.posicao;
  return officialPos;
}

export function normalizarBoardView(raw: { personal_lists?: unknown; placements?: unknown } | null | undefined): BoardViewPrefs {
  const lists = Array.isArray(raw?.personal_lists) ? (raw!.personal_lists as PersonalList[]) : [];
  const placements =
    raw?.placements && typeof raw.placements === "object" ? (raw.placements as Record<string, Placement>) : {};
  const ids = new Set(lists.map((l) => l.id));
  const clean: Record<string, Placement> = {};
  for (const [cardId, p] of Object.entries(placements)) {
    if (p && ids.has(p.listId)) clean[cardId] = { listId: p.listId, posicao: Number(p.posicao) || 0 };
  }
  return {
    personalLists: lists
      .filter((l) => l && typeof l.id === "string")
      .map((l) => ({ id: l.id, nome: String(l.nome ?? ""), posicao: Number(l.posicao) || 0, cor: l.cor ?? null })),
    placements: clean,
  };
}

export function lerBoardViewLocal(userId: string, boardId: string): BoardViewPrefs {
  try {
    const raw = localStorage.getItem(key(userId, boardId));
    if (!raw) return EMPTY_BOARD_VIEW;
    const j = JSON.parse(raw);
    return normalizarBoardView({ personal_lists: j.personalLists, placements: j.placements });
  } catch {
    return EMPTY_BOARD_VIEW;
  }
}

export function salvarBoardViewLocal(userId: string, boardId: string, prefs: BoardViewPrefs) {
  try {
    localStorage.setItem(key(userId, boardId), JSON.stringify(prefs));
  } catch {
    /* cheio */
  }
}
