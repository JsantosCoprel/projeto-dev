/**
 * Modo teste: sem login. O "usuário atual" é quem foi escolhido no seletor do topo.
 * A interface (`user`, `profile`, `isAdmin`) é a mesma que o kanban-core espera,
 * então quando entrar o login real só este arquivo muda.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentUserId, onCurrentUserChange, setCurrentUserId } from "@/data/session";
import { listarPerfis, type Perfil } from "@/services/pessoasService";

type AuthValue = {
  user: { id: string; email: string | null } | null;
  profile: Perfil | null;
  perfis: Perfil[];
  isAdmin: boolean;
  isCoordenador: boolean;
  loading: boolean;
  trocarUsuario: (id: string) => void;
};

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [userId, setUserId] = useState<string | null>(() => getCurrentUserId());
  const perfisQ = useQuery({ queryKey: ["perfis"], queryFn: listarPerfis });
  const perfis = useMemo(() => perfisQ.data ?? [], [perfisQ.data]);

  useEffect(() => onCurrentUserChange(setUserId), []);

  // Sem usuário escolhido (ou removido): assume o primeiro admin.
  useEffect(() => {
    if (!perfis.length) return;
    if (!userId || !perfis.some((p) => p.id === userId)) {
      const fallback = perfis.find((p) => p.papel === "admin") ?? perfis[0];
      setCurrentUserId(fallback.id);
    }
  }, [perfis, userId]);

  const trocarUsuario = useCallback(
    (id: string) => {
      setCurrentUserId(id);
      void qc.invalidateQueries();
    },
    [qc],
  );

  const profile = perfis.find((p) => p.id === userId) ?? null;
  const value: AuthValue = {
    user: profile ? { id: profile.id, email: profile.email } : null,
    profile,
    perfis,
    isAdmin: profile?.papel === "admin",
    isCoordenador: profile?.papel === "admin" || profile?.papel === "coordenador",
    loading: perfisQ.isLoading,
    trocarUsuario,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth fora do AuthProvider");
  return v;
}
