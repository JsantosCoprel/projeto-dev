/** Time favorito por usuário (abre primeiro em /quadros). */
export const QUADROS_ESCOLHER_PATH = "/quadros";

const key = (userId: string) => `portal-dev-coprel:time-favorito:${userId}`;

export function lerTimeFavorito(userId: string): string | null {
  try {
    return localStorage.getItem(key(userId));
  } catch {
    return null;
  }
}

export function salvarTimeFavorito(userId: string, teamId: string) {
  localStorage.setItem(key(userId), teamId);
}

export function limparTimeFavorito(userId: string) {
  localStorage.removeItem(key(userId));
}

export function ordenarTimesComFavorito<T extends { id: string; nome?: string | null }>(
  teams: T[],
  favoriteId: string | null,
): T[] {
  return [...teams].sort((a, b) => {
    if (a.id === favoriteId) return -1;
    if (b.id === favoriteId) return 1;
    return String(a.nome ?? "").localeCompare(String(b.nome ?? ""), "pt-BR");
  });
}
