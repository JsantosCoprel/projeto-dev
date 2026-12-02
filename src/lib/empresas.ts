/** Empresas eram um recorte do Marketing; no Portal DEV ficam desligadas. */
export type Empresa = {
  id: string;
  nome: string;
  nome_curto?: string | null;
  logo_url?: string | null;
  sigla?: string | null;
  cor_primaria?: string | null;
  cor_secundaria?: string | null;
};

export function canScopeEmpresa(_id: string | null | undefined): boolean {
  return false;
}

export function findEmpresaById(empresas: Empresa[], id: string | null | undefined): Empresa | undefined {
  return id ? empresas.find((e) => e.id === id) : undefined;
}
