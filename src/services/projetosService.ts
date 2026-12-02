/**
 * Fila de projetos: ordem de desenvolvimento priorizada.
 * "Iniciar desenvolvimento" cria um cartão no quadro do time DEV; o status do projeto
 * acompanha o cartão (lista "Concluído" ⇒ entregue, mesma regra do kanban-core).
 */
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserId } from "@/data/session";
import { midPosition } from "@/lib/kanban";
import { listaKanbanEhConcluida } from "@/lib/kanban-card";
import { registrarAtividade, notificar } from "@/services/atividadesService";
import { lerConfig } from "@/services/configService";

export type StatusProjeto = "fila" | "desenvolvimento" | "pausado" | "entregue";
export type Esforco = "P" | "M" | "G" | "GG";
export type CriterioPronto = { id: string; texto: string; feito: boolean; por?: string | null; em?: string | null };
export type Marco = {
  id: string;
  projeto_id: string;
  titulo: string;
  descricao: string | null;
  data_prevista: string | null;
  data_real: string | null;
  posicao: number;
};
export type Apontamento = {
  id: string;
  projeto_id: string;
  profile_id: string | null;
  card_id: string | null;
  data: string;
  minutos: number;
  descricao: string | null;
  created_at: string;
  pessoa?: { nome: string } | null;
};
export type Prioridade = "baixa" | "media" | "alta" | "critica";

export type Projeto = {
  id: string;
  titulo: string;
  descricao: string;
  ideia_id: string | null;
  prioridade: Prioridade;
  responsavel_id: string | null;
  previsao: string | null;
  status: StatusProjeto;
  posicao: number;
  card_id: string | null;
  board_id: string | null;
  repositorio: string | null;
  tags: string[];
  iniciado_em: string | null;
  entregue_em: string | null;
  codigo: string | null;
  valor: number;
  urgencia: number;
  esforco: Esforco;
  solicitante: string | null;
  solicitante_email: string | null;
  area: string | null;
  sistema_ids: string[];
  criterios_pronto: CriterioPronto[];
  horas_previstas: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  responsavel?: { id: string; nome: string } | null;
  card?: { id: string; titulo: string; list?: { id: string; nome: string } | null } | null;
  ideia?: { id: string; titulo: string } | null;
};

export const STATUS_PROJETO: Record<StatusProjeto, { label: string; cls: string }> = {
  fila: { label: "Na fila", cls: "bg-gray-800 text-gray-300" },
  desenvolvimento: { label: "Em desenvolvimento", cls: "bg-blue-500/15 text-blue-300" },
  pausado: { label: "Pausado", cls: "bg-amber-500/15 text-amber-300" },
  entregue: { label: "Entregue", cls: "bg-emerald-500/15 text-emerald-300" },
};

export const PRIORIDADE: Record<Prioridade, { label: string; cls: string; peso: number }> = {
  critica: { label: "Crítica", cls: "bg-red-500/90 text-white", peso: 4 },
  alta: { label: "Alta", cls: "bg-orange-500/80 text-white", peso: 3 },
  media: { label: "Média", cls: "bg-coprel-lime text-black", peso: 2 },
  baixa: { label: "Baixa", cls: "bg-gray-800 text-gray-300", peso: 1 },
};

export const ESFORCO_PESO: Record<Esforco, number> = { P: 1, M: 2, G: 3, GG: 5 };

/** Pontuação de priorização: (valor × urgência) ÷ esforço. Quanto maior, mais cedo. */
export function pontuacao(p: { valor?: number | null; urgencia?: number | null; esforco?: Esforco | null }) {
  const v = p.valor ?? 3;
  const u = p.urgencia ?? 3;
  const e = ESFORCO_PESO[p.esforco ?? "M"] ?? 2;
  return Math.round(((v * u) / e) * 10) / 10;
}

export function dodPendentes(p: Pick<Projeto, "criterios_pronto">) {
  return (p.criterios_pronto ?? []).filter((c) => !c.feito);
}

const SELECT =
  "*, responsavel:profiles!responsavel_id(id, nome), card:cards(id, titulo, list:board_lists(id, nome)), ideia:ideias(id, titulo)";

/** Ajusta o status pelo cartão do kanban antes de listar. */
async function sincronizarComKanban() {
  const { data } = await supabase
    .from("projetos")
    .select("id, titulo, status, criterios_pronto, card:cards(id, archived, list:board_lists(nome))")
    .not("card_id", "is", null);
  for (const p of (data ?? []) as any[]) {
    const lista = p.card?.list?.nome as string | undefined;
    if (!lista) continue;
    const cardConcluido = listaKanbanEhConcluida(lista);
    // Definição de Pronto: só entrega com o checklist completo.
    const concluido = cardConcluido && dodPendentes(p).length === 0;
    if (concluido && p.status !== "entregue") {
      await supabase
        .from("projetos")
        .update({ status: "entregue", entregue_em: new Date().toISOString() })
        .eq("id", p.id);
      await registrarAtividade({
        tipo: "projeto_entregue",
        modulo: "projetos",
        titulo: `Projeto entregue: ${p.titulo}`,
        link: `/projetos/${p.id}`,
        ref_id: p.id,
      });
    } else if (!concluido && p.status === "entregue") {
      await supabase.from("projetos").update({ status: "desenvolvimento", entregue_em: null }).eq("id", p.id);
    } else if (!cardConcluido && p.status === "fila") {
      await supabase.from("projetos").update({ status: "desenvolvimento" }).eq("id", p.id);
    }
  }
}

export async function listarProjetos(): Promise<Projeto[]> {
  await sincronizarComKanban();
  const { data, error } = await supabase.from("projetos").select(SELECT).order("posicao");
  if (error) throw error;
  return data as Projeto[];
}

export async function buscarProjeto(id: string): Promise<Projeto | null> {
  await sincronizarComKanban();
  const { data, error } = await supabase.from("projetos").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Projeto | null;
}

export async function criarProjeto(
  input: Partial<Projeto> & { titulo: string },
  opts?: { silencioso?: boolean },
): Promise<Projeto> {
  const { data: ultimos } = await supabase
    .from("projetos")
    .select("posicao")
    .order("posicao", { ascending: false })
    .limit(1);
  const posicao = midPosition(ultimos?.[0]?.posicao ?? null, null);
  const cfg = await lerConfig();
  const { data: todos } = await supabase.from("projetos").select("codigo");
  const maior = Math.max(
    0,
    ...((todos ?? []) as { codigo: string | null }[]).map((x) => Number(x.codigo?.split("-")[1]) || 0),
  );
  const criterios_pronto =
    input.criterios_pronto ??
    cfg.dod_padrao.map((texto, i) => ({ id: `${Date.now()}-${i}`, texto, feito: false }));
  const { data, error } = await supabase
    .from("projetos")
    .insert({
      ...input,
      posicao,
      codigo: `${cfg.prefixo_codigo}-${maior + 1}`,
      criterios_pronto,
      created_by: getCurrentUserId(),
    })
    .select()
    .single();
  if (error) throw error;
  if (!opts?.silencioso)
    await registrarAtividade({
      tipo: "projeto_criado",
      modulo: "projetos",
      titulo: `Projeto adicionado à fila: ${input.titulo}`,
      link: `/projetos/${data.id}`,
      ref_id: data.id,
    });
  return data as Projeto;
}

export async function atualizarProjeto(id: string, patch: Partial<Projeto>) {
  const { responsavel, card, ideia, ...clean } = patch as any;
  const { data: antes } = await supabase.from("projetos").select("titulo, responsavel_id").eq("id", id).single();
  const { error } = await supabase.from("projetos").update(clean).eq("id", id);
  if (error) throw error;
  if (patch.responsavel_id && patch.responsavel_id !== antes?.responsavel_id) {
    const data = antes;
    await notificar({
      recipientIds: [patch.responsavel_id],
      type: "projeto",
      preview: `Você é o responsável pelo projeto: ${data?.titulo}`,
      link: `/projetos/${id}`,
    });
  }
}

export async function excluirProjeto(id: string) {
  await supabase.from("ideias").update({ projeto_id: null }).eq("projeto_id", id);
  const { error } = await supabase.from("projetos").delete().eq("id", id);
  if (error) throw error;
}

/** Reordena a fila (posições estilo Trello). */
export async function moverNaFila(id: string, before: number | null, after: number | null) {
  await supabase.from("projetos").update({ posicao: midPosition(before, after) }).eq("id", id);
}

/** Quadro onde os projetos viram cartões: time "Desenvolvimento" → quadro "Desenvolvimento". */
export async function quadroDeDesenvolvimento(): Promise<{ boardId: string; listId: string }> {
  const me = getCurrentUserId();
  let { data: team } = await supabase.from("teams").select("id").eq("slug", "desenvolvimento").maybeSingle();
  if (!team) {
    const res = await supabase
      .from("teams")
      .insert({ nome: "Desenvolvimento", slug: "desenvolvimento", created_by: me, cor: "#1b1464" })
      .select("id")
      .single();
    team = res.data;
  }
  let { data: board } = await supabase
    .from("boards")
    .select("id")
    .eq("team_id", team!.id)
    .eq("archived", false)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!board) {
    const res = await supabase
      .from("boards")
      .insert({ team_id: team!.id, nome: "Desenvolvimento", created_by: me })
      .select("id")
      .single();
    board = res.data;
  }
  const { data: lists } = await supabase
    .from("board_lists")
    .select("id, nome, posicao")
    .eq("board_id", board!.id)
    .eq("archived", false)
    .order("posicao");
  const alvo =
    (lists ?? []).find((l: any) => /a fazer|to ?do/i.test(l.nome)) ??
    (lists ?? []).find((l: any) => !/backlog/i.test(l.nome) && !listaKanbanEhConcluida(l.nome)) ??
    lists?.[0];
  if (!alvo) throw new Error("O quadro de desenvolvimento não tem etapas.");
  return { boardId: board!.id, listId: alvo.id };
}

export async function iniciarDesenvolvimento(id: string): Promise<{ boardId: string; cardId: string }> {
  const projeto = await buscarProjeto(id);
  if (!projeto) throw new Error("Projeto não encontrado");
  if (projeto.card_id && projeto.board_id) return { boardId: projeto.board_id, cardId: projeto.card_id };
  const { boardId, listId } = await quadroDeDesenvolvimento();
  const { data: ultimo } = await supabase
    .from("cards")
    .select("posicao")
    .eq("list_id", listId)
    .order("posicao", { ascending: false })
    .limit(1);
  const { data: card, error } = await supabase
    .from("cards")
    .insert({
      board_id: boardId,
      list_id: listId,
      titulo: projeto.codigo ? `${projeto.codigo} · ${projeto.titulo}` : projeto.titulo,
      descricao: `${projeto.descricao || ""}<p><a href="/projetos/${projeto.id}">↗ Ver projeto no Portal DEV</a></p>`,
      posicao: midPosition(ultimo?.[0]?.posicao ?? null, null),
      due_at: projeto.previsao ? new Date(`${projeto.previsao}T18:00:00`).toISOString() : null,
      created_by: getCurrentUserId(),
    })
    .select("id")
    .single();
  if (error) throw error;
  if (projeto.responsavel_id)
    await supabase.from("card_members").insert({ card_id: card.id, profile_id: projeto.responsavel_id });
  await supabase
    .from("projetos")
    .update({ card_id: card.id, board_id: boardId, status: "desenvolvimento", iniciado_em: new Date().toISOString() })
    .eq("id", id);
  await registrarAtividade({
    tipo: "projeto_iniciado",
    modulo: "projetos",
    titulo: `Desenvolvimento iniciado: ${projeto.titulo}`,
    link: `/projetos/${id}`,
    ref_id: id,
  });
  return { boardId, cardId: card.id };
}

/** Reordena a fila inteira pela pontuação (empate: prioridade). */
export async function ordenarPorPontuacao(projetos: Projeto[]) {
  const ativos = projetos
    .filter((p) => p.status !== "entregue")
    .sort((a, b) => pontuacao(b) - pontuacao(a) || PRIORIDADE[b.prioridade].peso - PRIORIDADE[a.prioridade].peso);
  for (const [i, p] of ativos.entries()) {
    await supabase.from("projetos").update({ posicao: (i + 1) * 1000 }).eq("id", p.id);
  }
  await registrarAtividade({
    tipo: "fila_reordenada",
    modulo: "projetos",
    titulo: "Fila de projetos reordenada pela pontuação",
    link: "/projetos",
  });
}

/** Marca/desmarca um item da Definição de Pronto. */
export async function marcarCriterio(projeto: Projeto, criterioId: string, feito: boolean) {
  const criterios = projeto.criterios_pronto.map((c) =>
    c.id === criterioId
      ? { ...c, feito, por: feito ? getCurrentUserId() : null, em: feito ? new Date().toISOString() : null }
      : c,
  );
  await supabase.from("projetos").update({ criterios_pronto: criterios }).eq("id", projeto.id);
}

export async function salvarCriterios(projetoId: string, criterios: CriterioPronto[]) {
  await supabase.from("projetos").update({ criterios_pronto: criterios }).eq("id", projetoId);
}

// ---------------------------------------------------------------- marcos
export async function listarMarcos(projetoId?: string): Promise<Marco[]> {
  let q = supabase.from("marcos").select("*").order("data_prevista", { ascending: true, nullsFirst: false });
  if (projetoId) q = q.eq("projeto_id", projetoId);
  const { data } = await q;
  return (data ?? []) as Marco[];
}

export async function salvarMarco(m: Partial<Marco> & { projeto_id: string; titulo: string }) {
  if (m.id) await supabase.from("marcos").update(m).eq("id", m.id);
  else await supabase.from("marcos").insert(m);
}

export async function removerMarco(id: string) {
  await supabase.from("marcos").delete().eq("id", id);
}

// ---------------------------------------------------------------- horas
export async function listarApontamentos(projetoId?: string): Promise<Apontamento[]> {
  let q = supabase
    .from("apontamentos")
    .select("*, pessoa:profiles!profile_id(nome)")
    .order("data", { ascending: false });
  if (projetoId) q = q.eq("projeto_id", projetoId);
  const { data } = await q;
  return (data ?? []) as Apontamento[];
}

export async function apontarHoras(a: { projeto_id: string; data: string; minutos: number; descricao?: string | null }) {
  if (!a.minutos || a.minutos <= 0) throw new Error("Informe o tempo.");
  await supabase.from("apontamentos").insert({ ...a, profile_id: getCurrentUserId() });
}

export async function removerApontamento(id: string) {
  await supabase.from("apontamentos").delete().eq("id", id);
}

/** Minutos registrados pelo botão "Iniciar" dos itens de checklist do cartão do projeto. */
export async function minutosDoChecklist(cardId: string | null): Promise<number> {
  if (!cardId) return 0;
  const { data: listas } = await supabase.from("card_checklists").select("id").eq("card_id", cardId);
  const ids = ((listas ?? []) as { id: string }[]).map((l) => l.id);
  if (!ids.length) return 0;
  const { data } = await supabase
    .from("card_checklist_items")
    .select("started_at, completed_at")
    .in("checklist_id", ids);
  let total = 0;
  for (const it of (data ?? []) as { started_at: string | null; completed_at: string | null }[]) {
    if (!it.started_at) continue;
    const fim = it.completed_at ? new Date(it.completed_at) : new Date();
    total += Math.max(0, (fim.getTime() - new Date(it.started_at).getTime()) / 60000);
  }
  return Math.round(total);
}

/** Link de e-mail para avisar o solicitante sobre o status do projeto. */
export function mailtoSolicitante(p: Projeto) {
  if (!p.solicitante_email) return null;
  const st = STATUS_PROJETO[p.status].label;
  const linhas = [
    `Olá${p.solicitante ? `, ${p.solicitante}` : ""}!`,
    "",
    `Atualização do projeto ${p.codigo ?? ""} — ${p.titulo}:`,
    `• Status: ${st}`,
    p.card?.list ? `• Etapa atual: ${p.card.list.nome}` : null,
    p.previsao ? `• Previsão de entrega: ${new Date(`${p.previsao}T12:00:00`).toLocaleDateString("pt-BR")}` : null,
    p.responsavel ? `• Responsável no time DEV: ${p.responsavel.nome}` : null,
    "",
    "Time de Desenvolvimento Coprel",
  ].filter((x): x is string => x !== null);
  return `mailto:${encodeURIComponent(p.solicitante_email)}?subject=${encodeURIComponent(
    `[${p.codigo ?? "Projeto"}] ${p.titulo} — ${st}`,
  )}&body=${encodeURIComponent(linhas.join("\n"))}`;
}

/** Move o cartão do projeto para a etapa de revisão ou de concluído do quadro. */
export async function moverCartaoDoProjeto(p: Projeto, alvo: "revisao" | "concluido") {
  if (!p.card_id || !p.board_id) throw new Error("Projeto ainda não tem cartão no quadro.");
  const { data: listas } = await supabase
    .from("board_lists")
    .select("id, nome, posicao")
    .eq("board_id", p.board_id)
    .eq("archived", false)
    .order("posicao");
  const lista = ((listas ?? []) as { id: string; nome: string }[]).find((l) =>
    alvo === "concluido" ? listaKanbanEhConcluida(l.nome) : /revis|qa|homolog/i.test(l.nome),
  );
  if (!lista) throw new Error(`O quadro não tem uma etapa de ${alvo === "concluido" ? "concluído" : "revisão"}.`);
  await supabase
    .from("cards")
    .update({ list_id: lista.id, completed_at: alvo === "concluido" ? new Date().toISOString() : null })
    .eq("id", p.card_id);
  return lista.nome;
}
