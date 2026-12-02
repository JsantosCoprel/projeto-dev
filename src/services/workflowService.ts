/** Etapas configuráveis do fluxo de aprovação de ideias. */
import { supabase } from "@/integrations/supabase/client";
import { midPosition } from "@/lib/kanban";
import type { Papel, Perfil } from "@/services/pessoasService";

export type RegraAprovacao = "qualquer" | "todos";
export type Etapa = {
  id: string;
  nome: string;
  descricao: string | null;
  posicao: number;
  /** Pessoas específicas que aprovam. */
  aprovadores: string[];
  /** Papéis que aprovam (qualquer pessoa com o papel). */
  papeis: Papel[];
  /** "qualquer": um aprovador basta. "todos": todos os aprovadores listados precisam aprovar. */
  regra: RegraAprovacao;
  exige_parecer: boolean;
  cor: string;
};

export async function listarEtapas(): Promise<Etapa[]> {
  const { data, error } = await supabase.from("workflow_etapas").select("*").order("posicao");
  if (error) throw error;
  return data as Etapa[];
}

export async function criarEtapa(e: Partial<Etapa> & { nome: string }) {
  const etapas = await listarEtapas();
  const posicao = midPosition(etapas.at(-1)?.posicao ?? null, null);
  const { data, error } = await supabase
    .from("workflow_etapas")
    .insert({ ...e, posicao })
    .select()
    .single();
  if (error) throw error;
  return data as Etapa;
}

export async function atualizarEtapa(id: string, patch: Partial<Etapa>) {
  const { error } = await supabase.from("workflow_etapas").update(patch).eq("id", id);
  if (error) throw error;
}

export async function removerEtapa(id: string) {
  const { count } = await supabase
    .from("ideias")
    .select("id", { count: "exact", head: true })
    .eq("etapa_id", id)
    .in("status", ["em_aprovacao", "devolvida"]);
  if (count) throw new Error(`Há ${count} ideia(s) nesta etapa. Decida ou mova antes de remover.`);
  const { error } = await supabase.from("workflow_etapas").delete().eq("id", id);
  if (error) throw error;
}

export async function moverEtapa(etapas: Etapa[], id: string, direcao: -1 | 1) {
  const i = etapas.findIndex((e) => e.id === id);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= etapas.length) return;
  const a = etapas[i];
  const b = etapas[j];
  await atualizarEtapa(a.id, { posicao: b.posicao });
  await atualizarEtapa(b.id, { posicao: a.posicao });
}

/** Quem pode decidir nesta etapa. */
export function aprovadoresDaEtapa(etapa: Etapa, perfis: Perfil[]): Perfil[] {
  return perfis.filter((p) => p.ativo !== false && (etapa.aprovadores.includes(p.id) || etapa.papeis.includes(p.papel)));
}

export function podeDecidir(etapa: Etapa | null | undefined, perfil: Perfil | null | undefined): boolean {
  if (!etapa || !perfil) return false;
  return etapa.aprovadores.includes(perfil.id) || etapa.papeis.includes(perfil.papel);
}

export function descreverRegra(etapa: Etapa, perfis: Perfil[]): string {
  const nomes = aprovadoresDaEtapa(etapa, perfis).map((p) => p.nome.split(" ")[0]);
  const quem = nomes.length ? nomes.join(", ") : "ninguém configurado";
  return etapa.regra === "todos" ? `Todos aprovam: ${quem}` : `Qualquer um aprova: ${quem}`;
}
