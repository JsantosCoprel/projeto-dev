import type { Empresa } from "@/lib/empresas";

/** Compatibilidade com o kanban-core: sem empresas no Portal DEV. */
const EMPTY: { empresas: Empresa[]; empresaAtiva: Empresa | null } = { empresas: [], empresaAtiva: null };

export function useEmpresa() {
  return EMPTY;
}
