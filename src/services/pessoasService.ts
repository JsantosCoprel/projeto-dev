import { supabase } from "@/integrations/supabase/client";

export type Papel = "dev" | "coordenador" | "admin";
export type Perfil = {
  id: string;
  nome: string;
  email: string | null;
  avatar_url: string | null;
  papel: Papel;
  cargo: string | null;
  ativo: boolean;
  /** Projetos em desenvolvimento ao mesmo tempo. */
  capacidade?: number;
};

export const PAPEL_LABEL: Record<Papel, string> = {
  dev: "Desenvolvedor",
  coordenador: "Coordenador",
  admin: "Administrador",
};

export async function listarPerfis(): Promise<Perfil[]> {
  const { data, error } = await supabase.from("profiles").select("*").order("nome");
  if (error) throw error;
  return (data ?? []) as Perfil[];
}

export async function criarPerfil(p: { nome: string; email: string; papel: Papel; cargo?: string | null }) {
  const { data, error } = await supabase.from("profiles").insert(p).select().single();
  if (error) throw error;
  // Todo mundo entra nos times existentes (portal aberto para o time DEV).
  const { data: teams } = await supabase.from("teams").select("id");
  for (const t of teams ?? []) {
    await supabase.from("team_members").insert({ team_id: t.id, profile_id: data.id, role: "member" });
  }
  return data as Perfil;
}

export async function atualizarPerfil(id: string, patch: Partial<Perfil>) {
  const { error } = await supabase.from("profiles").update(patch).eq("id", id);
  if (error) throw error;
}

export async function removerPerfil(id: string) {
  const { error } = await supabase.from("profiles").delete().eq("id", id);
  if (error) throw error;
}
