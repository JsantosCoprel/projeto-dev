/**
 * Ideias e fluxo de aprovação.
 * rascunho → em_aprovacao (etapa 1 … N) → aprovada (vira projeto na fila)
 *                     ↘ devolvida (autor ajusta e reenvia na mesma etapa)
 *                     ↘ reprovada
 */
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserId } from "@/data/session";
import { registrarAtividade, notificar } from "@/services/atividadesService";
import { listarEtapas, aprovadoresDaEtapa, podeDecidir, type Etapa } from "@/services/workflowService";
import { listarPerfis, type Perfil } from "@/services/pessoasService";
import { criarProjeto } from "@/services/projetosService";

export type StatusIdeia = "rascunho" | "em_aprovacao" | "devolvida" | "aprovada" | "reprovada";
export type Esforco = "P" | "M" | "G" | "GG";
export type LinkRef = { titulo: string; url: string };

export type Ideia = {
  id: string;
  titulo: string;
  problema: string;
  proposta: string;
  beneficio: string;
  areas: string[];
  esforco: Esforco;
  tags: string[];
  links: LinkRef[];
  status: StatusIdeia;
  etapa_id: string | null;
  projeto_id: string | null;
  /** Quem já aprovou a etapa atual (para regra "todos"). */
  aprovacoes_etapa: string[];
  /** 1–5: quanto valor gera. */
  valor: number;
  /** 1–5: quão urgente é. */
  urgencia: number;
  autor_id: string | null;
  created_at: string;
  updated_at: string;
  autor?: { id: string; nome: string } | null;
};

export type TipoEvento =
  | "criada"
  | "enviada"
  | "reenviada"
  | "aprovou"
  | "avancou"
  | "reprovou"
  | "devolveu"
  | "comentario"
  | "aprovada"
  | "editada";

export type EventoIdeia = {
  id: string;
  ideia_id: string;
  autor_id: string | null;
  tipo: TipoEvento;
  etapa_id: string | null;
  texto: string | null;
  created_at: string;
  autor?: { id: string; nome: string } | null;
  etapa?: { id: string; nome: string } | null;
};

export const STATUS_IDEIA: Record<StatusIdeia, { label: string; cls: string }> = {
  rascunho: { label: "Rascunho", cls: "bg-gray-800 text-gray-300" },
  em_aprovacao: { label: "Em aprovação", cls: "bg-amber-500/15 text-amber-300" },
  devolvida: { label: "Devolvida p/ ajuste", cls: "bg-orange-500/15 text-orange-300" },
  aprovada: { label: "Aprovada", cls: "bg-emerald-500/15 text-emerald-300" },
  reprovada: { label: "Reprovada", cls: "bg-red-500/15 text-red-300" },
};

export const ESFORCO_LABEL: Record<Esforco, string> = {
  P: "P · dias",
  M: "M · 1–2 semanas",
  G: "G · 1 mês",
  GG: "GG · trimestre+",
};

const SELECT_IDEIA = "*, autor:profiles!autor_id(id, nome)";

export async function listarIdeias(): Promise<Ideia[]> {
  const { data, error } = await supabase.from("ideias").select(SELECT_IDEIA).order("updated_at", { ascending: false });
  if (error) throw error;
  return data as Ideia[];
}

export async function buscarIdeia(id: string): Promise<{ ideia: Ideia; eventos: EventoIdeia[] } | null> {
  const { data, error } = await supabase.from("ideias").select(SELECT_IDEIA).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const ev = await supabase
    .from("ideia_eventos")
    .select("*, autor:profiles!autor_id(id, nome), etapa:workflow_etapas(id, nome)")
    .eq("ideia_id", id)
    .order("created_at", { ascending: true });
  return { ideia: data as Ideia, eventos: (ev.data ?? []) as EventoIdeia[] };
}

async function evento(ideiaId: string, tipo: TipoEvento, extra?: { etapa_id?: string | null; texto?: string | null }) {
  await supabase.from("ideia_eventos").insert({ ideia_id: ideiaId, autor_id: getCurrentUserId(), tipo, ...extra });
}

export type IdeiaInput = Pick<Ideia, "titulo" | "problema" | "proposta" | "beneficio" | "areas" | "esforco" | "tags" | "links" | "valor" | "urgencia">;

export async function criarIdeia(input: IdeiaInput, enviar: boolean): Promise<Ideia> {
  const { data, error } = await supabase
    .from("ideias")
    .insert({ ...input, autor_id: getCurrentUserId(), status: "rascunho" })
    .select()
    .single();
  if (error) throw error;
  await evento(data.id, "criada");
  await registrarAtividade({
    tipo: "ideia_criada",
    modulo: "ideias",
    titulo: `Nova ideia: ${input.titulo}`,
    link: `/ideias/${data.id}`,
    ref_id: data.id,
  });
  if (enviar) await enviarParaAprovacao(data.id);
  return data as Ideia;
}

export async function atualizarIdeia(id: string, patch: Partial<IdeiaInput>) {
  const { error } = await supabase.from("ideias").update(patch).eq("id", id);
  if (error) throw error;
  await evento(id, "editada");
}

export async function excluirIdeia(id: string) {
  const { error } = await supabase.from("ideias").delete().eq("id", id);
  if (error) throw error;
}

async function avisarAprovadores(ideia: { id: string; titulo: string; autor_id?: string | null }, etapa: Etapa, perfis: Perfil[]) {
  await notificar({
    recipientIds: aprovadoresDaEtapa(etapa, perfis)
      .map((p) => p.id)
      .filter((id) => id !== (ideia as { autor_id?: string | null }).autor_id),
    type: "ideia_aprovacao",
    preview: `Aguardando sua decisão em "${etapa.nome}": ${ideia.titulo}`,
    link: `/ideias/${ideia.id}`,
  });
}

/** Rascunho → 1ª etapa; devolvida → volta para a etapa que devolveu. */
export async function enviarParaAprovacao(id: string) {
  const [res, etapas, perfis] = await Promise.all([buscarIdeia(id), listarEtapas(), listarPerfis()]);
  if (!res) throw new Error("Ideia não encontrada");
  if (!etapas.length) throw new Error("Configure ao menos uma etapa de aprovação em Configurações → Fluxo.");
  const { ideia } = res;
  const reenvio = ideia.status === "devolvida" && ideia.etapa_id && etapas.some((e) => e.id === ideia.etapa_id);
  const etapa = reenvio ? etapas.find((e) => e.id === ideia.etapa_id)! : etapas[0];
  await supabase
    .from("ideias")
    .update({ status: "em_aprovacao", etapa_id: etapa.id, aprovacoes_etapa: [] })
    .eq("id", id);
  await evento(id, reenvio ? "reenviada" : "enviada", { etapa_id: etapa.id });
  await avisarAprovadores(ideia, etapa, perfis);
  await registrarAtividade({
    tipo: "ideia_enviada",
    modulo: "ideias",
    titulo: `${reenvio ? "Ideia reenviada" : "Ideia enviada"} para ${etapa.nome}: ${ideia.titulo}`,
    link: `/ideias/${id}`,
    ref_id: id,
  });
}

export type Decisao = "aprovar" | "reprovar" | "devolver";

export async function decidir(id: string, decisao: Decisao, parecer: string) {
  const [res, etapas, perfis] = await Promise.all([buscarIdeia(id), listarEtapas(), listarPerfis()]);
  if (!res) throw new Error("Ideia não encontrada");
  const { ideia } = res;
  const etapa = etapas.find((e) => e.id === ideia.etapa_id);
  const me = perfis.find((p) => p.id === getCurrentUserId());
  if (ideia.status !== "em_aprovacao" || !etapa) throw new Error("Esta ideia não está aguardando aprovação.");
  if (!podeDecidir(etapa, me)) throw new Error(`Você não é aprovador da etapa "${etapa.nome}".`);
  if (ideia.autor_id === me!.id) throw new Error("Quem propôs a ideia não decide sobre ela.");
  if ((etapa.exige_parecer || decisao !== "aprovar") && !parecer.trim())
    throw new Error("Escreva o parecer para registrar a decisão.");

  const link = `/ideias/${id}`;
  const autorAviso = ideia.autor_id ? [ideia.autor_id] : [];

  if (decisao === "reprovar") {
    await supabase.from("ideias").update({ status: "reprovada" }).eq("id", id);
    await evento(id, "reprovou", { etapa_id: etapa.id, texto: parecer });
    await notificar({ recipientIds: autorAviso, type: "ideia_decisao", preview: `Sua ideia foi reprovada em "${etapa.nome}": ${ideia.titulo}`, link });
    await registrarAtividade({ tipo: "ideia_reprovada", modulo: "ideias", titulo: `Ideia reprovada em ${etapa.nome}: ${ideia.titulo}`, descricao: parecer, link, ref_id: id });
    return;
  }
  if (decisao === "devolver") {
    await supabase.from("ideias").update({ status: "devolvida", aprovacoes_etapa: [] }).eq("id", id);
    await evento(id, "devolveu", { etapa_id: etapa.id, texto: parecer });
    await notificar({ recipientIds: autorAviso, type: "ideia_decisao", preview: `Sua ideia voltou para ajuste em "${etapa.nome}": ${ideia.titulo}`, link });
    await registrarAtividade({ tipo: "ideia_devolvida", modulo: "ideias", titulo: `Ideia devolvida para ajuste: ${ideia.titulo}`, descricao: parecer, link, ref_id: id });
    return;
  }

  // aprovar
  const aprovacoes = [...new Set([...(ideia.aprovacoes_etapa ?? []), me!.id])];
  await evento(id, "aprovou", { etapa_id: etapa.id, texto: parecer || null });
  const necessarios = aprovadoresDaEtapa(etapa, perfis)
    .map((p) => p.id)
    .filter((pid) => pid !== ideia.autor_id);
  const completa = etapa.regra === "qualquer" || necessarios.every((pid) => aprovacoes.includes(pid));
  if (!completa) {
    await supabase.from("ideias").update({ aprovacoes_etapa: aprovacoes }).eq("id", id);
    return;
  }

  const idx = etapas.findIndex((e) => e.id === etapa.id);
  const proxima = etapas[idx + 1];
  if (proxima) {
    await supabase.from("ideias").update({ etapa_id: proxima.id, aprovacoes_etapa: [] }).eq("id", id);
    await evento(id, "avancou", { etapa_id: proxima.id });
    await avisarAprovadores(ideia, proxima, perfis);
    await notificar({ recipientIds: autorAviso, type: "ideia_decisao", preview: `Sua ideia passou de "${etapa.nome}" e foi para "${proxima.nome}"`, link });
    await registrarAtividade({ tipo: "ideia_avancou", modulo: "ideias", titulo: `${ideia.titulo} passou de ${etapa.nome} → ${proxima.nome}`, link, ref_id: id });
    return;
  }

  // última etapa: aprovada → entra na fila de projetos
  const projeto = await criarProjeto(
    {
      titulo: ideia.titulo,
      descricao: [
        ideia.problema && `<h3>Problema</h3><p>${escapeHtml(ideia.problema)}</p>`,
        ideia.proposta && `<h3>Proposta</h3><p>${escapeHtml(ideia.proposta)}</p>`,
        ideia.beneficio && `<h3>Benefício esperado</h3><p>${escapeHtml(ideia.beneficio)}</p>`,
      ]
        .filter(Boolean)
        .join(""),
      ideia_id: ideia.id,
      tags: ideia.tags,
      valor: ideia.valor ?? 3,
      urgencia: ideia.urgencia ?? 3,
      esforco: ideia.esforco,
      area: ideia.areas?.[0] ?? null,
    },
    { silencioso: true },
  );
  await supabase.from("ideias").update({ status: "aprovada", aprovacoes_etapa: [], projeto_id: projeto.id }).eq("id", id);
  await evento(id, "aprovada", { etapa_id: etapa.id });
  await notificar({ recipientIds: autorAviso, type: "ideia_decisao", preview: `Sua ideia foi aprovada e entrou na fila de projetos: ${ideia.titulo}`, link: `/projetos/${projeto.id}` });
  await registrarAtividade({
    tipo: "ideia_aprovada",
    modulo: "ideias",
    titulo: `Ideia aprovada e na fila de projetos: ${ideia.titulo}`,
    link: `/projetos/${projeto.id}`,
    ref_id: id,
  });
}

export async function comentarIdeia(id: string, texto: string) {
  if (!texto.trim()) return;
  await evento(id, "comentario", { texto: texto.trim() });
  await supabase.from("ideias").update({ updated_at: new Date().toISOString() }).eq("id", id);
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
}
