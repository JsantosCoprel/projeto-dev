/**
 * Sessão do modo teste: sem login, o usuário escolhe "quem está usando" no topo.
 * Quando houver login real, isto vira o `auth.uid()` do Supabase.
 */
const KEY = "portal-dev-coprel:usuario-atual";
const listeners = new Set<(id: string | null) => void>();

export function getCurrentUserId(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setCurrentUserId(id: string | null) {
  if (id) localStorage.setItem(KEY, id);
  else localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn(id));
}

export function onCurrentUserChange(fn: (id: string | null) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
