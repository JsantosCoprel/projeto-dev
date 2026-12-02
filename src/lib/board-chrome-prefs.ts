/** Preferências visuais do quadro por usuário (só neste navegador). */
export type BoardChromePrefs = {
  listColors: Record<string, string>;
  collapsedListIds: string[];
  labelsShowText: boolean;
};

export const EMPTY_BOARD_CHROME: BoardChromePrefs = {
  listColors: {},
  collapsedListIds: [],
  labelsShowText: true,
};

const key = (userId: string, boardId: string) => `portal-dev-coprel:board-chrome:${userId}:${boardId}`;

export function lerBoardChromeLocal(userId: string, boardId: string): BoardChromePrefs {
  try {
    const raw = localStorage.getItem(key(userId, boardId));
    if (!raw) return EMPTY_BOARD_CHROME;
    const j = JSON.parse(raw);
    return {
      listColors: j.listColors && typeof j.listColors === "object" ? j.listColors : {},
      collapsedListIds: Array.isArray(j.collapsedListIds) ? j.collapsedListIds : [],
      labelsShowText: j.labelsShowText !== false,
    };
  } catch {
    return EMPTY_BOARD_CHROME;
  }
}

export function salvarBoardChromeLocal(userId: string, boardId: string, prefs: BoardChromePrefs) {
  try {
    localStorage.setItem(key(userId, boardId), JSON.stringify(prefs));
  } catch {
    /* cheio */
  }
}
