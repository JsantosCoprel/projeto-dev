/**
 * Preferências de filtro do Kanban por usuário + quadro.
 * v3: q, person, due, labelIds, apenasMinhas.
 * v2 (legado): só apenasMinhas global — usado como fallback de mine.
 */

import type { BoardDueFilter, BoardUrlFilters } from "@/lib/board-url-filters";
import { EMPTY_BOARD_URL_FILTERS } from "@/lib/board-url-filters";

export type BoardFilterPrefs = BoardUrlFilters;

function storageKeyV3(userId: string, boardId: string) {
  return `coprel.board-filters.v3.${userId}.${boardId}`;
}

function storageKeyV2(userId: string) {
  return `coprel.board-filters.v2.${userId}`;
}

function parseDue(raw: unknown): BoardDueFilter {
  if (raw === "late" || raw === "week" || raw === "none") return raw;
  return "";
}

function normalizePrefs(parsed: Partial<BoardFilterPrefs> | null | undefined): BoardFilterPrefs | null {
  if (typeof parsed !== "object" || parsed == null) return null;
  return {
    q: typeof parsed.q === "string" ? parsed.q.trim() : "",
    person: typeof parsed.person === "string" ? parsed.person.trim() : "",
    due: parseDue(parsed.due),
    labelIds: Array.isArray(parsed.labelIds)
      ? parsed.labelIds.map((s) => String(s).trim()).filter(Boolean)
      : [],
    apenasMinhas: parsed.apenasMinhas !== false,
  };
}

function lerV2ApenasMinhas(userId: string): boolean | null {
  try {
    const raw = localStorage.getItem(storageKeyV2(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { apenasMinhas?: boolean };
    if (typeof parsed !== "object" || parsed == null) return null;
    return parsed.apenasMinhas !== false;
  } catch {
    return null;
  }
}

/** Default na 1ª visita: só minhas tarefas. */
export function defaultBoardFilterPrefs(): BoardFilterPrefs {
  return {
    ...EMPTY_BOARD_URL_FILTERS,
    apenasMinhas: true,
  };
}

export function lerBoardFilterPrefs(userId: string, boardId: string): BoardFilterPrefs | null {
  try {
    const raw = localStorage.getItem(storageKeyV3(userId, boardId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BoardFilterPrefs>;
      return normalizePrefs(parsed);
    }
  } catch {
    /* ignore */
  }

  const mineV2 = lerV2ApenasMinhas(userId);
  if (mineV2 == null) return null;
  return {
    ...EMPTY_BOARD_URL_FILTERS,
    apenasMinhas: mineV2,
  };
}

export function salvarBoardFilterPrefs(
  userId: string,
  boardId: string,
  prefs: BoardFilterPrefs,
) {
  try {
    const normalized: BoardFilterPrefs = {
      q: (prefs.q || "").trim(),
      person: (prefs.person || "").trim(),
      due: parseDue(prefs.due),
      labelIds: (prefs.labelIds || []).map((s) => String(s).trim()).filter(Boolean),
      apenasMinhas: Boolean(prefs.apenasMinhas),
    };
    localStorage.setItem(storageKeyV3(userId, boardId), JSON.stringify(normalized));
    // Mantém v2 alinhado para código/legado que ainda leia só mine global.
    localStorage.setItem(
      storageKeyV2(userId),
      JSON.stringify({ apenasMinhas: normalized.apenasMinhas }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}
