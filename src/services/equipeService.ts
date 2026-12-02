/** Ritos do time (daily, planejamento, retro, encontro), ausências e capacidade. */
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserId } from "@/data/session";
import { midPosition } from "@/lib/kanban";
import { registrarAtividade } from "@/services/atividadesService";
import { quadroDeDesenvolvimento } from "@/services/projetosService";
import { salvarAula } from "@/services/conteudoService";

export type TipoRito = "daily" | "planejamento" | "retro" | "encontro" | "outro";
export type AcaoRito = { id: string; texto: string; responsavel_id: string | null; card_id: string | null; board_id?: string | null };
export type Rito = {
  id: string;
  tipo: TipoRito;
  titulo: string;
  data: string;
  pauta: string;
  ata: string;
  participantes: string[];
  acoes: AcaoRito[];
  aula_id: string | null;
  projeto_id: string | null;
  status: "agendado" | "realizado";
  created_by: string | null;
  created_at: string;
};

export const TIPO_RITO: Record<TipoRito, { label: string; icone: string }> = {
  daily: { label: "Daily", icone: "☀️" },
  planejamento: { label: "Planejamento", icone: "🗓️" },
  retro: { label: "Retrospectiva", icone: "🔁" },
  encontro: { label: "Encontro DEV", icone: "🎥" },
  outro: { label: "Reunião", icone: "💬" },
};

/** Pautas-modelo para começar cada rito. */
export const PAUTA_MODELO: Record<TipoRito, string> = {
  daily: "<ul><li>O que fiz ontem</li><li>O que farei hoje</li><li>Impedimentos</li></ul>",
  planejamento: "<ul><li>Revisão da fila de projetos e pontuações</li><li>Capacidade do time no período</li><li>Compromissos do ciclo</li><li>Riscos e dependências</li></ul>",
  retro: "<ul><li>O que funcionou bem</li><li>O que pode melhorar</li><li>Ações para o próximo ciclo</li></ul>",
  encontro: "<ul><li>Demos</li><li>Decisões técnicas</li><li>Padrões novos ou alterados</li><li>Avisos</li></ul>",
  outro: "<ul><li>Objetivo</li><li>Pontos</li><li>Encaminhamentos</li></ul>",
};

export async function listarRitos(): Promise<Rito[]> {
  const { data, error } = await supabase.from("ritos").select("*").order("data", { ascending: false });
  if (error) throw error;
  return data as Rito[];
}

export async function buscarRito(id: string): Promise<Rito | null> {
  const { data } = await supabase.from("ritos").select("*").eq("id", id).maybeSingle();
  return data as Rito | null;
}

export async function salvarRito(r: Partial<Rito> & { titulo: string; tipo: TipoRito; data: string }): Promise<string> {
  if (r.id) {
    const { error } = await supabase.from("ritos").update(r).eq("id", r.id);
    if (error) throw error;
    return r.id;
  }
  const { data, error } = await supabase
    .from("ritos")
    .insert({ pauta: PAUTA_MODELO[r.tipo], ...r, created_by: getCurrentUserId() })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export async function excluirRito(id: string) {
  await supabase.from("ritos").delete().eq("id", id);
}

/** Transforma as ações pendentes da ata em cartões no quadro de Desenvolvimento. */
export async function acoesParaCartoes(rito: Rito): Promise<number> {
  const pendentes = rito.acoes.filter((a) => !a.card_id && a.texto.trim());
  if (!pendentes.length) return 0;
  const { boardId, listId } = await quadroDeDesenvolvimento();
  const { data: ult } = await supabase.from("cards").select("posicao").eq("list_id", listId).order("posicao", { ascending: false }).limit(1);
  let pos = (ult?.[0]?.posicao as number | undefined) ?? null;
  const acoes = [...rito.acoes];
  for (const a of pendentes) {
    pos = midPosition(pos, null);
    const { data: card } = await supabase
      .from("cards")
      .insert({
        board_id: boardId,
        list_id: listId,
        titulo: a.texto.trim(),
        descricao: `<p>Ação definida em <a href="/ritos/${rito.id}">${rito.titulo}</a>.</p>`,
        posicao: pos,
        created_by: getCurrentUserId(),
      })
      .select("id")
      .single();
    if (card && a.responsavel_id) await supabase.from("card_members").insert({ card_id: card.id, profile_id: a.responsavel_id });
    const i = acoes.findIndex((x) => x.id === a.id);
    acoes[i] = { ...a, card_id: card?.id ?? null, board_id: boardId };
  }
  await supabase.from("ritos").update({ acoes }).eq("id", rito.id);
  return pendentes.length;
}

/** Publica a ata como conteúdo na trilha "Encontros DEV" (cria a trilha se não existir). */
export async function ataParaConteudo(rito: Rito): Promise<string> {
  if (rito.aula_id) return rito.aula_id;
  let { data: trilha } = await supabase.from("trilhas").select("id").eq("titulo", "Encontros DEV").maybeSingle();
  if (!trilha) {
    const res = await supabase
      .from("trilhas")
      .insert({ titulo: "Encontros DEV", icone: "🎥", descricao: "Atas e gravações dos ritos do time.", created_by: getCurrentUserId() })
      .select("id")
      .single();
    trilha = res.data;
  }
  const { data: pessoas } = await supabase.from("profiles").select("id, nome").in("id", rito.participantes);
  const acoes = rito.acoes.length
    ? `<h3>Ações</h3><ul>${rito.acoes.map((a) => `<li>${a.texto}</li>`).join("")}</ul>`
    : "";
  const aulaId = await salvarAula(null, {
    trilha_id: trilha!.id,
    titulo: `${TIPO_RITO[rito.tipo].label} — ${rito.titulo}`,
    descricao: `<h3>Pauta</h3>${rito.pauta}<h3>Ata</h3>${rito.ata || "<p>—</p>"}${acoes}`,
    video_url: null,
    data_encontro: rito.data.slice(0, 10),
    palestrantes: ((pessoas ?? []) as { nome: string }[]).map((p) => p.nome),
    duracao_min: null,
    tags: [rito.tipo],
    projeto_id: rito.projeto_id,
  });
  await supabase.from("ritos").update({ aula_id: aulaId, status: "realizado" }).eq("id", rito.id);
  await registrarAtividade({ tipo: "ata_publicada", modulo: "conteudo", titulo: `Ata publicada: ${rito.titulo}`, link: `/conteudo/aula/${aulaId}`, ref_id: rito.id });
  return aulaId;
}

// ---------------------------------------------------------------- ausências
export type Ausencia = { id: string; profile_id: string; inicio: string; fim: string; motivo: string; created_at: string };

export async function listarAusencias(): Promise<Ausencia[]> {
  const { data } = await supabase.from("ausencias").select("*").order("inicio");
  return (data ?? []) as Ausencia[];
}

export async function salvarAusencia(a: { profile_id: string; inicio: string; fim: string; motivo: string }) {
  if (a.fim < a.inicio) throw new Error("A data final é antes da inicial.");
  await supabase.from("ausencias").insert(a);
}

export async function removerAusencia(id: string) {
  await supabase.from("ausencias").delete().eq("id", id);
}

export function ausenteEm(ausencias: Ausencia[], profileId: string, diaISO: string) {
  return ausencias.find((a) => a.profile_id === profileId && a.inicio <= diaISO && a.fim >= diaISO) ?? null;
}
