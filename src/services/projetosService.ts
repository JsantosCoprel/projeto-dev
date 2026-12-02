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

export type StatusProjeto = "fila" | "desenvolvimento" | "pausado" | "entregue";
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

const SELECT =
  "*, responsavel:profiles!responsavel_id(id, nome), card:cards(id, titulo, list:board_lists(id, nome)), ideia:ideias(id, titulo)";

/** Ajusta o status pelo cartão do kanban antes de listar. */
async function sincronizarComKanban() {
  const { data } = await supabase
    .from("projetos")
    .select("id, titulo, status, card:cards(id, archived, list:board_lists(nome))")
    .not("card_id", "is", null);
  for (const p of (data ?? []) as any[]) {
    const lista = p.card?.list?.nome as string | undefined;
    if (!lista) continue;
    const concluido = listaKanbanEhConcluida(lista);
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
    } else if (!concluido && p.status === "fila") {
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
  const { data, error } = await supabase
    .from("projetos")
    .insert({ ...input, posicao, created_by: getCurrentUserId() })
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
      titulo: projeto.titulo,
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
