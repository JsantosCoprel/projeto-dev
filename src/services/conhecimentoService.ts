/**
 * Conhecimento do time: catálogo de sistemas, registro de decisões técnicas (ADR)
 * e biblioteca de padrões.
 */
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserId } from "@/data/session";
import { registrarAtividade } from "@/services/atividadesService";

// ---------------------------------------------------------------- sistemas
export type Criticidade = "baixa" | "media" | "alta" | "critica";
export type StatusSistema = "ativo" | "em_construcao" | "legado" | "desativado";

export type Sistema = {
  id: string;
  nome: string;
  sigla: string | null;
  descricao: string;
  tecnologias: string[];
  responsavel_id: string | null;
  repositorio: string | null;
  url_producao: string | null;
  servidor: string | null;
  criticidade: Criticidade;
  status: StatusSistema;
  integracoes: string[];
  area: string | null;
  created_at: string;
  updated_at: string;
  responsavel?: { id: string; nome: string } | null;
};

export const STATUS_SISTEMA: Record<StatusSistema, { label: string; cls: string }> = {
  ativo: { label: "Ativo", cls: "bg-emerald-500/15 text-emerald-300" },
  em_construcao: { label: "Em construção", cls: "bg-blue-500/15 text-blue-300" },
  legado: { label: "Legado", cls: "bg-amber-500/15 text-amber-300" },
  desativado: { label: "Desativado", cls: "bg-gray-800 text-gray-400" },
};

export const CRITICIDADE: Record<Criticidade, { label: string; cls: string }> = {
  critica: { label: "Crítico", cls: "bg-red-500/90 text-white" },
  alta: { label: "Alta", cls: "bg-orange-500/80 text-white" },
  media: { label: "Média", cls: "bg-gray-700 text-white" },
  baixa: { label: "Baixa", cls: "bg-gray-800 text-gray-300" },
};

export async function listarSistemas(): Promise<Sistema[]> {
  const { data, error } = await supabase
    .from("sistemas")
    .select("*, responsavel:profiles!responsavel_id(id, nome)")
    .order("nome");
  if (error) throw error;
  return data as Sistema[];
}

export async function salvarSistema(s: Partial<Sistema> & { nome: string }): Promise<string> {
  const { responsavel, ...clean } = s as any;
  if (s.id) {
    const { error } = await supabase.from("sistemas").update(clean).eq("id", s.id);
    if (error) throw error;
    return s.id;
  }
  const { data, error } = await supabase.from("sistemas").insert(clean).select("id").single();
  if (error) throw error;
  await registrarAtividade({
    tipo: "sistema_catalogado",
    modulo: "conteudo",
    titulo: `Sistema catalogado: ${s.nome}`,
    link: `/sistemas/${data.id}`,
    ref_id: data.id,
  });
  return data.id;
}

export async function excluirSistema(id: string) {
  const { error } = await supabase.from("sistemas").delete().eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------------- decisões (ADR)
export type StatusDecisao = "proposta" | "aceita" | "substituida" | "rejeitada";
export type Decisao = {
  id: string;
  numero: number;
  titulo: string;
  status: StatusDecisao;
  contexto: string;
  decisao: string;
  alternativas: string;
  consequencias: string;
  projeto_id: string | null;
  sistema_id: string | null;
  substituida_por: string | null;
  tags: string[];
  autor_id: string | null;
  created_at: string;
  updated_at: string;
  autor?: { id: string; nome: string } | null;
  projeto?: { id: string; titulo: string; codigo: string | null } | null;
  sistema?: { id: string; nome: string } | null;
};

export const STATUS_DECISAO: Record<StatusDecisao, { label: string; cls: string }> = {
  proposta: { label: "Proposta", cls: "bg-blue-500/15 text-blue-300" },
  aceita: { label: "Aceita", cls: "bg-emerald-500/15 text-emerald-300" },
  substituida: { label: "Substituída", cls: "bg-gray-800 text-gray-400" },
  rejeitada: { label: "Rejeitada", cls: "bg-red-500/15 text-red-300" },
};

const SELECT_DECISAO =
  "*, autor:profiles!autor_id(id, nome), projeto:projetos(id, titulo, codigo), sistema:sistemas(id, nome)";

export async function listarDecisoes(): Promise<Decisao[]> {
  const { data, error } = await supabase.from("decisoes").select(SELECT_DECISAO).order("numero", { ascending: false });
  if (error) throw error;
  return data as Decisao[];
}

export async function salvarDecisao(d: Partial<Decisao> & { titulo: string }): Promise<string> {
  const { autor, projeto, sistema, ...clean } = d as any;
  if (d.id) {
    const { error } = await supabase.from("decisoes").update(clean).eq("id", d.id);
    if (error) throw error;
    return d.id;
  }
  const { data: ult } = await supabase.from("decisoes").select("numero").order("numero", { ascending: false }).limit(1);
  const numero = ((ult?.[0]?.numero as number | undefined) ?? 0) + 1;
  const { data, error } = await supabase
    .from("decisoes")
    .insert({ ...clean, numero, autor_id: getCurrentUserId() })
    .select("id")
    .single();
  if (error) throw error;
  await registrarAtividade({
    tipo: "decisao_registrada",
    modulo: "conteudo",
    titulo: `Decisão técnica ADR-${String(numero).padStart(3, "0")}: ${d.titulo}`,
    link: `/decisoes/${data.id}`,
    ref_id: data.id,
  });
  return data.id;
}

export async function excluirDecisao(id: string) {
  const { error } = await supabase.from("decisoes").delete().eq("id", id);
  if (error) throw error;
}

export const codigoAdr = (n: number) => `ADR-${String(n).padStart(3, "0")}`;

// ---------------------------------------------------------------- padrões
export type Padrao = {
  id: string;
  titulo: string;
  categoria: string;
  conteudo: string;
  tags: string[];
  posicao: number;
  autor_id: string | null;
  created_at: string;
  updated_at: string;
  autor?: { id: string; nome: string } | null;
};

export const CATEGORIAS_PADRAO = ["Código", "Git e versionamento", "Code review", "Banco de dados", "Segurança", "Deploy e infraestrutura", "Processo"];

export async function listarPadroes(): Promise<Padrao[]> {
  const { data, error } = await supabase
    .from("padroes")
    .select("*, autor:profiles!autor_id(id, nome)")
    .order("categoria")
    .order("titulo");
  if (error) throw error;
  return data as Padrao[];
}

export async function salvarPadrao(p: Partial<Padrao> & { titulo: string }): Promise<string> {
  const { autor, ...clean } = p as any;
  if (p.id) {
    const { error } = await supabase.from("padroes").update({ ...clean, autor_id: getCurrentUserId() }).eq("id", p.id);
    if (error) throw error;
    await registrarAtividade({ tipo: "padrao_atualizado", modulo: "conteudo", titulo: `Padrão atualizado: ${p.titulo}`, link: `/padroes/${p.id}`, ref_id: p.id });
    return p.id;
  }
  const { data, error } = await supabase
    .from("padroes")
    .insert({ ...clean, autor_id: getCurrentUserId() })
    .select("id")
    .single();
  if (error) throw error;
  await registrarAtividade({ tipo: "padrao_publicado", modulo: "conteudo", titulo: `Novo padrão: ${p.titulo}`, link: `/padroes/${data.id}`, ref_id: data.id });
  return data.id;
}

export async function excluirPadrao(id: string) {
  const { error } = await supabase.from("padroes").delete().eq("id", id);
  if (error) throw error;
}
