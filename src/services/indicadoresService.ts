/** Indicadores do time e resumo semanal, calculados a partir dos dados do portal. */
import { supabase } from "@/integrations/supabase/client";
import { listarProjetos, type Projeto } from "@/services/projetosService";
import { listarIdeias, type Ideia } from "@/services/ideiasService";
import { listarEtapas } from "@/services/workflowService";

const DIA = 86400000;
const dias = (a: string, b: string) => Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / DIA);
const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export type Indicadores = {
  leadTimeIdeiaEntrega: number | null;
  cicloDesenvolvimento: number | null;
  taxaAprovacao: number | null;
  decididas: number;
  entregasPorMes: { mes: string; rotulo: string; entregas: number }[];
  tempoPorEtapa: { etapa: string; cor: string; dias: number | null; itens: number }[];
  noPrazo: { noPrazo: number; atrasadas: number };
  horasPorProjeto: { projeto: string; codigo: string | null; previstas: number | null; registradas: number }[];
  emAndamento: number;
};

export async function calcularIndicadores(): Promise<Indicadores> {
  const [projetos, ideias, etapas, evRes, apRes] = await Promise.all([
    listarProjetos(),
    listarIdeias(),
    listarEtapas(),
    supabase.from("ideia_eventos").select("ideia_id, tipo, etapa_id, created_at").order("created_at"),
    supabase.from("apontamentos").select("projeto_id, minutos"),
  ]);
  const eventos = (evRes.data ?? []) as { ideia_id: string; tipo: string; etapa_id: string | null; created_at: string }[];

  // Lead time: ideia criada → projeto entregue
  const lead: number[] = [];
  const ciclo: number[] = [];
  for (const p of projetos) {
    if (p.status !== "entregue" || !p.entregue_em) continue;
    const ideia = ideias.find((i) => i.id === p.ideia_id);
    lead.push(dias(ideia?.created_at ?? p.created_at, p.entregue_em));
    if (p.iniciado_em) ciclo.push(dias(p.iniciado_em, p.entregue_em));
  }

  // Aprovação: aprovadas / (aprovadas + reprovadas)
  const aprovadas = ideias.filter((i) => i.status === "aprovada").length;
  const reprovadas = ideias.filter((i) => i.status === "reprovada").length;
  const decididas = aprovadas + reprovadas;

  // Entregas por mês (últimos 6 meses)
  const hoje = new Date();
  const entregasPorMes = Array.from({ length: 6 }, (_, k) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - (5 - k), 1);
    const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      mes,
      rotulo: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      entregas: projetos.filter((p) => p.entregue_em?.startsWith(mes)).length,
    };
  });

  // Tempo médio em cada etapa: do evento de entrada (enviada/avançou/reenviada) até a saída seguinte
  const porEtapa = new Map<string, number[]>();
  const porIdeia = new Map<string, typeof eventos>();
  for (const e of eventos) porIdeia.set(e.ideia_id, [...(porIdeia.get(e.ideia_id) ?? []), e]);
  for (const lista of porIdeia.values()) {
    let entrada: { etapa: string; em: string } | null = null;
    for (const e of lista) {
      if ((e.tipo === "enviada" || e.tipo === "avancou" || e.tipo === "reenviada") && e.etapa_id) {
        if (entrada && e.tipo === "avancou") porEtapa.set(entrada.etapa, [...(porEtapa.get(entrada.etapa) ?? []), dias(entrada.em, e.created_at)]);
        entrada = { etapa: e.etapa_id, em: e.created_at };
      } else if (entrada && (e.tipo === "reprovou" || e.tipo === "devolveu" || e.tipo === "aprovada")) {
        porEtapa.set(entrada.etapa, [...(porEtapa.get(entrada.etapa) ?? []), dias(entrada.em, e.created_at)]);
        entrada = null;
      }
    }
  }
  const tempoPorEtapa = etapas.map((et) => ({
    etapa: et.nome,
    cor: et.cor,
    dias: media(porEtapa.get(et.id) ?? []),
    itens: ideias.filter((i) => i.etapa_id === et.id && (i.status === "em_aprovacao" || i.status === "devolvida")).length,
  }));

  // Prazo
  let noPrazo = 0;
  let atrasadas = 0;
  for (const p of projetos) {
    if (p.status !== "entregue" || !p.previsao || !p.entregue_em) continue;
    if (p.entregue_em.slice(0, 10) <= p.previsao) noPrazo++;
    else atrasadas++;
  }

  // Horas
  const minutos = new Map<string, number>();
  for (const a of (apRes.data ?? []) as { projeto_id: string; minutos: number }[])
    minutos.set(a.projeto_id, (minutos.get(a.projeto_id) ?? 0) + a.minutos);
  const horasPorProjeto = projetos
    .filter((p) => p.horas_previstas || minutos.get(p.id))
    .map((p) => ({
      projeto: p.titulo,
      codigo: p.codigo,
      previstas: p.horas_previstas,
      registradas: Math.round(((minutos.get(p.id) ?? 0) / 60) * 10) / 10,
    }));

  return {
    leadTimeIdeiaEntrega: media(lead),
    cicloDesenvolvimento: media(ciclo),
    taxaAprovacao: decididas ? aprovadas / decididas : null,
    decididas,
    entregasPorMes,
    tempoPorEtapa,
    noPrazo: { noPrazo, atrasadas },
    horasPorProjeto,
    emAndamento: projetos.filter((p) => p.status === "desenvolvimento").length,
  };
}

// ---------------------------------------------------------------- status semanal
export type StatusSemanal = {
  de: string;
  ate: string;
  entregues: Projeto[];
  iniciados: Projeto[];
  novasIdeias: Ideia[];
  aprovadas: Ideia[];
  atrasados: Projeto[];
  ideiasParadas: { ideia: Ideia; dias: number; etapa: string }[];
  texto: string;
};

export async function gerarStatusSemanal(): Promise<StatusSemanal> {
  const [projetos, ideias, etapas] = await Promise.all([listarProjetos(), listarIdeias(), listarEtapas()]);
  const agora = new Date();
  const de = new Date(agora.getTime() - 7 * DIA).toISOString();
  const ate = agora.toISOString();
  const hoje = ate.slice(0, 10);
  const naSemana = (iso: string | null | undefined) => !!iso && iso >= de;

  const entregues = projetos.filter((p) => naSemana(p.entregue_em));
  const iniciados = projetos.filter((p) => naSemana(p.iniciado_em));
  const novasIdeias = ideias.filter((i) => i.status !== "rascunho" && naSemana(i.created_at));
  const aprovadas = ideias.filter((i) => i.status === "aprovada" && naSemana(i.updated_at));
  const atrasados = projetos.filter((p) => p.status !== "entregue" && p.previsao && p.previsao < hoje);
  const ideiasParadas = ideias
    .filter((i) => i.status === "em_aprovacao" && dias(i.updated_at, ate) >= 7)
    .map((i) => ({ ideia: i, dias: Math.floor(dias(i.updated_at, ate)), etapa: etapas.find((e) => e.id === i.etapa_id)?.nome ?? "—" }));

  const fmt = (d: string) => new Date(d).toLocaleDateString("pt-BR");
  const item = (p: Projeto) => `  • ${p.codigo ? `${p.codigo} · ` : ""}${p.titulo}${p.responsavel ? ` (${p.responsavel.nome})` : ""}`;
  const linhas = [
    `STATUS SEMANAL · TIME DE DESENVOLVIMENTO COPREL`,
    `${fmt(de)} a ${fmt(ate)}`,
    "",
    `ENTREGUES (${entregues.length})`,
    ...(entregues.length ? entregues.map(item) : ["  —"]),
    "",
    `INICIADOS (${iniciados.length})`,
    ...(iniciados.length ? iniciados.map(item) : ["  —"]),
    "",
    `EM DESENVOLVIMENTO (${projetos.filter((p) => p.status === "desenvolvimento").length})`,
    ...projetos.filter((p) => p.status === "desenvolvimento").map((p) => `${item(p)}${p.card?.list ? ` — ${p.card.list.nome}` : ""}`),
    "",
    `IDEIAS: ${novasIdeias.length} nova(s), ${aprovadas.length} aprovada(s) na semana`,
    ...aprovadas.map((i) => `  • ${i.titulo}`),
    "",
    `ATENÇÃO`,
    ...(atrasados.length ? atrasados.map((p) => `  ⚠ Atrasado: ${item(p).trim().slice(2)} (previsto ${fmt(`${p.previsao}T12:00:00`)})`) : []),
    ...ideiasParadas.map((x) => `  ⚠ Ideia parada há ${x.dias} dias em ${x.etapa}: ${x.ideia.titulo}`),
    ...(!atrasados.length && !ideiasParadas.length ? ["  Nada travado."] : []),
    "",
    `Fila completa: ${location.origin}/projetos`,
  ];

  return { de, ate, entregues, iniciados, novasIdeias, aprovadas, atrasados, ideiasParadas, texto: linhas.join("\n") };
}
