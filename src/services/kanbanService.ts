/**
 * Kanban — I/O com o backend (Supabase hoje).
 * Páginas/componentes chamam daqui; helpers puros ficam em @/lib/kanban*.
 * Cut-paste das queries atuais — sem mudar comportamento.
 */

import { addDays, format, isBefore, parseISO, startOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  isColumnMissingError,
  isKanbanDetailSchemaMissing,
  isSchemaMissingError,
  isTableMissing,
  listaKanbanEhConcluida,
  noteQueryError,
  type BoardLabel,
  type CardAttachment,
  type CardComment,
  type CardMemberRow,
  type Checklist,
  type ChecklistItem,
  type TeamMemberOption,
} from "@/lib/kanban-card";
import { listIdForRestore, midPosition } from "@/lib/kanban";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Board = Tables<"boards">;
type BoardList = Tables<"board_lists">;
export type Card = Tables<"cards">;

/* ------------------------------------------------------------------ types */

export type CardMeta = {
  members: CardMemberRow[];
  labelIds: string[];
  checklistDone: number;
  checklistTotal: number;
  /** Empresas vinculadas ao cartão (multi). */
  empresaIds: string[];
  /** Contagem de comentários (sem N+1). */
  commentCount: number;
  /** Contagem de anexos (sem N+1). */
  attachmentCount: number;
  /** Perfil de quem criou (solicitante / coordenador). */
  creator: {
    id: string;
    nome: string | null;
    email: string | null;
    avatar_url: string | null;
  } | null;
};

export function emptyCardMeta(): CardMeta {
  return {
    members: [],
    labelIds: [],
    checklistDone: 0,
    checklistTotal: 0,
    empresaIds: [],
    commentCount: 0,
    attachmentCount: 0,
    creator: null,
  };
}

export type BoardBundle = {
  board: Board;
  teamNome: string;
  lists: BoardList[];
  cards: Card[];
  boardLabels: BoardLabel[];
  /** União: membros do time + perfis aprovados (Membros / menções). */
  teamMembers: TeamMemberOption[];
  /** Só quem está em team_members do quadro (compartilhar / RLS). */
  boardTeamMembers: TeamMemberOption[];
  metaByCard: Record<string, CardMeta>;
  demandaCardIds: string[];
};

export type MinhaTarefaChecklist = {
  id: string;
  titulo: string;
  concluido: boolean;
  started_at: string | null;
  completed_at: string | null;
  due_at: string | null;
  assignee_id: string | null;
  checklist_id: string;
  checklist_titulo: string;
  card_id: string;
  card_titulo: string;
  board_id: string;
  board_nome: string;
};

export type AlertaKanban = {
  id: string;
  tipo: "prazo" | "atribuicao" | "membro";
  titulo: string;
  detalhe: string;
  boardId: string;
  cardId: string;
  urgente?: boolean;
};

export type ArquivadosBundle = {
  cards: Card[];
  names: Record<string, { nome: string; archived: boolean }>;
};

/* ----------------------------------------------------------- board meta */

/** Diretório de pessoas + etiquetas + progresso de checklist para os cartões do quadro. */
export async function buscarBoardMeta(
  boardCards: Card[],
  boardIdValue: string,
  teamId: string,
) {
  const cardIds = boardCards.map((c) => c.id);

  const creatorIds = [
    ...new Set(
      boardCards
        .map((c) => c.created_by)
        .filter((id): id is string => typeof id === "string" && !!id),
    ),
  ];

  const [
    membersTeamRes,
    profilesRes,
    labelsRes,
    creatorsRes,
    ceRes,
    cmRes,
    clRes,
    checkRes,
    commentsRes,
    attachmentsRes,
  ] = await Promise.all([
    db
      .from("team_members")
      .select("profile_id, profile:profiles(id, nome, email, avatar_url)")
      .eq("team_id", teamId),
    supabase
      .from("profiles")
      .select("id, nome, email, avatar_url")
      .eq("approval_status", "approved")
      .order("nome"),
    isTableMissing("board_labels")
      ? Promise.resolve({ data: null, error: null })
      : db
          .from("board_labels")
          .select("*")
          .eq("board_id", boardIdValue)
          .order("created_at"),
    creatorIds.length
      ? supabase
          .from("profiles")
          .select("id, nome, email, avatar_url")
          .in("id", creatorIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            nome: string | null;
            email: string | null;
            avatar_url: string | null;
          }[],
          error: null,
        }),
    cardIds.length && !isTableMissing("card_empresas")
      ? db
          .from("card_empresas")
          .select("card_id, empresa_id, created_at")
          .in("card_id", cardIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    cardIds.length && !isTableMissing("card_members")
      ? db
          .from("card_members")
          .select(
            "id, card_id, profile_id, created_at, profile:profiles(id, nome, email, avatar_url)",
          )
          .in("card_id", cardIds)
      : Promise.resolve({ data: null, error: null }),
    cardIds.length && !isTableMissing("card_labels")
      ? db.from("card_labels").select("card_id, label_id").in("card_id", cardIds)
      : Promise.resolve({ data: null, error: null }),
    cardIds.length && !isTableMissing("card_checklists")
      ? db.from("card_checklists").select("id, card_id").in("card_id", cardIds)
      : Promise.resolve({ data: null, error: null }),
    cardIds.length && !isTableMissing("card_comments")
      ? db.from("card_comments").select("card_id").in("card_id", cardIds)
      : Promise.resolve({ data: null, error: null }),
    cardIds.length && !isTableMissing("card_attachments")
      ? db.from("card_attachments").select("card_id").in("card_id", cardIds)
      : Promise.resolve({ data: null, error: null }),
  ]);

  let boardLabels: BoardLabel[] = [];
  if (!isTableMissing("board_labels")) {
    if (labelsRes.error) {
      noteQueryError("board_labels", labelsRes.error);
    } else {
      boardLabels = (labelsRes.data || []) as BoardLabel[];
    }
  }

  const fromTeam: TeamMemberOption[] = ((membersTeamRes.data || []) as {
    profile_id: string;
    profile: {
      id: string;
      nome: string | null;
      email: string | null;
      avatar_url: string | null;
    } | null;
  }[]).map((row) => ({
    profile_id: row.profile_id,
    nome: row.profile?.nome ?? null,
    email: row.profile?.email ?? null,
    avatar_url: row.profile?.avatar_url ?? null,
  }));

  const boardTeamMembers = [...fromTeam].sort((a, b) =>
    (a.nome || a.email || "").localeCompare(b.nome || b.email || "", "pt"),
  );

  const byId = new Map(fromTeam.map((m) => [m.profile_id, m]));
  for (const p of profilesRes.data || []) {
    if (!byId.has(p.id)) {
      byId.set(p.id, {
        profile_id: p.id,
        nome: p.nome,
        email: p.email,
        avatar_url: p.avatar_url,
      });
    }
  }
  const teamMembers = [...byId.values()].sort((a, b) =>
    (a.nome || a.email || "").localeCompare(b.nome || b.email || "", "pt"),
  );

  const metaByCard: Record<string, CardMeta> = {};
  for (const id of cardIds) {
    metaByCard[id] = emptyCardMeta();
  }

  if (creatorIds.length) {
    const byCreator = new Map(
      ((creatorsRes.data || []) as { id: string; nome: string | null; email: string | null; avatar_url: string | null }[]).map((p) => [
        p.id,
        {
          id: p.id,
          nome: p.nome,
          email: p.email,
          avatar_url: p.avatar_url,
        },
      ]),
    );
    for (const c of boardCards) {
      if (!c.created_by || !metaByCard[c.id]) continue;
      metaByCard[c.id].creator = byCreator.get(c.created_by) || null;
    }
  }

  if (cardIds.length && !isTableMissing("card_empresas")) {
    if (ceRes.error) {
      noteQueryError("card_empresas", ceRes.error);
    } else {
      for (const row of (ceRes.data || []) as {
        card_id: string;
        empresa_id: string;
      }[]) {
        if (!metaByCard[row.card_id]) continue;
        if (!metaByCard[row.card_id].empresaIds.includes(row.empresa_id)) {
          metaByCard[row.card_id].empresaIds.push(row.empresa_id);
        }
      }
    }
  }
  for (const c of boardCards) {
    if (!metaByCard[c.id]) continue;
    if (!metaByCard[c.id].empresaIds.length && c.empresa_id) {
      metaByCard[c.id].empresaIds = [c.empresa_id];
    }
  }

  if (cardIds.length) {
    if (!isTableMissing("card_members")) {
      if (cmRes.error) {
        noteQueryError("card_members", cmRes.error);
      } else {
        for (const m of (cmRes.data || []) as CardMemberRow[]) {
          if (!metaByCard[m.card_id]) continue;
          metaByCard[m.card_id].members.push(m);
        }
      }
    }

    if (!isTableMissing("card_labels")) {
      if (clRes.error) {
        noteQueryError("card_labels", clRes.error);
      } else {
        for (const l of (clRes.data || []) as { card_id: string; label_id: string }[]) {
          if (!metaByCard[l.card_id]) continue;
          metaByCard[l.card_id].labelIds.push(l.label_id);
        }
      }
    }

    if (!isTableMissing("card_checklists")) {
      if (checkRes.error) {
        noteQueryError("card_checklists", checkRes.error);
      } else {
        const checklists = (checkRes.data || []) as { id: string; card_id: string }[];
        if (checklists.length) {
          const { data: items, error: itemsErr } = await db
            .from("card_checklist_items")
            .select("checklist_id, concluido")
            .in(
              "checklist_id",
              checklists.map((c) => c.id),
            );
          if (itemsErr) noteQueryError("card_checklist_items", itemsErr);
          const checklistCard = new Map(checklists.map((c) => [c.id, c.card_id]));
          for (const it of (items || []) as { checklist_id: string; concluido: boolean }[]) {
            const cardId = checklistCard.get(it.checklist_id);
            if (!cardId || !metaByCard[cardId]) continue;
            metaByCard[cardId].checklistTotal += 1;
            if (it.concluido) metaByCard[cardId].checklistDone += 1;
          }
        }
      }
    }

    if (!isTableMissing("card_comments")) {
      if (commentsRes.error) {
        noteQueryError("card_comments", commentsRes.error);
      } else {
        for (const row of (commentsRes.data || []) as { card_id: string }[]) {
          if (!metaByCard[row.card_id]) continue;
          metaByCard[row.card_id].commentCount += 1;
        }
      }
    }

    if (!isTableMissing("card_attachments")) {
      if (attachmentsRes.error) {
        noteQueryError("card_attachments", attachmentsRes.error);
      } else {
        for (const row of (attachmentsRes.data || []) as { card_id: string }[]) {
          if (!metaByCard[row.card_id]) continue;
          metaByCard[row.card_id].attachmentCount += 1;
        }
      }
    }
  }

  return { boardLabels, teamMembers, boardTeamMembers, metaByCard };
}

/** Busca o quadro completo (board + time + listas + cartões + meta) numa única query cacheável. */
export async function buscarBoardBundle(boardId: string): Promise<BoardBundle> {
  const bRes = await supabase.from("boards").select("*").eq("id", boardId).single();
  if (bRes.error || !bRes.data) {
    throw new Error(bRes.error?.message || "Quadro não encontrado");
  }
  const board = bRes.data;

  const tRes = await supabase
    .from("teams")
    .select("nome")
    .eq("id", board.team_id)
    .maybeSingle();
  const teamNome = tRes.data?.nome || "";

  const [lRes, cRes] = await Promise.all([
    supabase
      .from("board_lists")
      .select("*")
      .eq("board_id", boardId)
      .eq("archived", false)
      .order("posicao", { ascending: true }),
    supabase
      .from("cards")
      .select("*")
      .eq("board_id", boardId)
      .eq("archived", false)
      .order("posicao", { ascending: true }),
  ]);
  if (lRes.error) toast.error(lRes.error.message);
  if (cRes.error) toast.error(cRes.error.message);
  const lists = lRes.data || [];
  const cards = cRes.data || [];

  const { boardLabels, teamMembers, boardTeamMembers, metaByCard } = await buscarBoardMeta(
    cards,
    boardId,
    board.team_id,
  );

  let demandaCardIds: string[] = [];
  try {
    const demRes = await db
      .from("demandas")
      .select("card_id")
      .eq("board_id", boardId)
      .not("card_id", "is", null);
    if (!demRes.error) {
      demandaCardIds = ((demRes.data || []) as { card_id: string }[])
        .map((r) => r.card_id)
        .filter(Boolean);
    }
  } catch {
    /* tabela pode não existir ainda */
  }

  return {
    board,
    teamNome,
    lists,
    cards,
    boardLabels,
    teamMembers,
    boardTeamMembers,
    metaByCard,
    demandaCardIds,
  };
}

export async function contarCardsArquivados(boardId: string): Promise<number> {
  const { count, error } = await supabase
    .from("cards")
    .select("id", { count: "exact", head: true })
    .eq("board_id", boardId)
    .eq("archived", true);
  if (error) throw error;
  return count ?? 0;
}

export async function carregarBoardViewPrefs(boardId: string, profileId: string) {
  if (isTableMissing("board_view_prefs")) return { data: null, error: null };
  const { data, error } = await db
    .from("board_view_prefs")
    .select("personal_lists, placements")
    .eq("board_id", boardId)
    .eq("profile_id", profileId)
    .maybeSingle();
  if (error) {
    if (isSchemaMissingError(error) || isColumnMissingError(error)) {
      noteQueryError("board_view_prefs", error);
    }
    return { data: null, error };
  }
  return { data, error: null };
}

export async function salvarBoardViewPrefs(opts: {
  boardId: string;
  profileId: string;
  personalLists: unknown;
  placements: unknown;
}) {
  if (isTableMissing("board_view_prefs")) return;
  const { error } = await db.from("board_view_prefs").upsert({
    board_id: opts.boardId,
    profile_id: opts.profileId,
    personal_lists: opts.personalLists,
    placements: opts.placements,
    updated_at: new Date().toISOString(),
  });
  if (!error) return;
  if (isSchemaMissingError(error) || isColumnMissingError(error)) {
    noteQueryError("board_view_prefs", error);
  }
}

/** Deep-link: cartão no quadro (ou qualquer quadro se boardId omitido). */
export async function buscarCardPorId(cardId: string, boardId?: string) {
  let q = supabase.from("cards").select("*").eq("id", cardId);
  if (boardId) q = q.eq("board_id", boardId);
  return q.maybeSingle();
}

/** Resultado da busca inteligente de cards (estilo Trello). */
export type CardBuscaResultado = {
  id: string;
  titulo: string;
  board_id: string;
  board_nome: string;
  list_id: string;
  list_nome: string;
  label_nomes: string[];
  /** Menor = melhor (ranking client-side). */
  rank: number;
};

/** Remove curingas ILIKE do termo digitado (evita quebrar o filtro). */
function sanitizeIlikeTerm(raw: string): string {
  return raw.replace(/[%_,]/g, " ").replace(/\s+/g, " ").trim();
}

function rankCardBusca(
  q: string,
  row: {
    titulo: string;
    descricao: string | null;
    board_nome: string;
    list_nome: string;
    label_nomes: string[];
  },
): number {
  const nq = q.trim().toLowerCase();
  const titulo = (row.titulo || "").toLowerCase();
  const desc = (row.descricao || "").toLowerCase();
  const board = (row.board_nome || "").toLowerCase();
  const list = (row.list_nome || "").toLowerCase();
  const labels = row.label_nomes.map((l) => l.toLowerCase());

  if (titulo.startsWith(nq)) return 0;
  if (titulo.includes(nq)) return 1;
  if (labels.some((l) => l.includes(nq))) return 2;
  if (desc.includes(nq)) return 3;
  if (board.includes(nq) || list.includes(nq)) return 4;
  return 5;
}

type CardBuscaRow = {
  id: string;
  titulo: string;
  descricao: string | null;
  board_id: string;
  list_id: string;
  board: { id: string; nome: string } | null;
  list: { id: string; nome: string } | null;
};

const CARD_BUSCA_SELECT = `
  id, titulo, descricao, board_id, list_id,
  board:boards(id, nome),
  list:board_lists(id, nome)
`;

/**
 * Busca cards ativos (não arquivados) acessíveis via RLS.
 * Casa título, descrição, etiquetas, nome do quadro e da lista.
 */
export async function buscarCardsKanban(
  query: string,
  opts?: { limit?: number },
): Promise<CardBuscaResultado[]> {
  const q = sanitizeIlikeTerm(query);
  if (q.length < 2) return [];

  const limit = Math.min(Math.max(opts?.limit ?? 30, 1), 50);
  const pattern = `%${q}%`;
  const byId = new Map<string, CardBuscaRow>();

  const mergeRows = (rows: CardBuscaRow[] | null | undefined) => {
    for (const row of rows || []) {
      if (!row?.id || byId.has(row.id)) continue;
      byId.set(row.id, row);
    }
  };

  const [{ data: byText }, { data: boardsMatch }, { data: listsMatch }] =
    await Promise.all([
      db
        .from("cards")
        .select(CARD_BUSCA_SELECT)
        .eq("archived", false)
        .or(`titulo.ilike."${pattern}",descricao.ilike."${pattern}"`)
        .limit(40),
      db.from("boards").select("id").ilike("nome", pattern).limit(20),
      db.from("board_lists").select("id").ilike("nome", pattern).limit(30),
    ]);

  mergeRows(byText as CardBuscaRow[]);

  const boardIds = ((boardsMatch || []) as { id: string }[]).map((b) => b.id);
  const listIds = ((listsMatch || []) as { id: string }[]).map((l) => l.id);

  const extraFetches: Promise<unknown>[] = [];
  if (boardIds.length) {
    extraFetches.push(
      db
        .from("cards")
        .select(CARD_BUSCA_SELECT)
        .eq("archived", false)
        .in("board_id", boardIds)
        .limit(40)
        .then((res: { data: CardBuscaRow[] | null }) => mergeRows(res.data)),
    );
  }
  if (listIds.length) {
    extraFetches.push(
      db
        .from("cards")
        .select(CARD_BUSCA_SELECT)
        .eq("archived", false)
        .in("list_id", listIds)
        .limit(40)
        .then((res: { data: CardBuscaRow[] | null }) => mergeRows(res.data)),
    );
  }

  // Etiquetas: board_labels → card_labels → cards
  if (!isTableMissing("board_labels") && !isTableMissing("card_labels")) {
    const { data: labelRows, error: labErr } = await db
      .from("board_labels")
      .select("id")
      .ilike("nome", pattern)
      .limit(40);
    if (labErr) {
      if (isSchemaMissingError(labErr) || isColumnMissingError(labErr)) {
        noteQueryError("board_labels", labErr);
      }
    } else {
      const labelIds = ((labelRows || []) as { id: string }[]).map((r) => r.id);
      if (labelIds.length) {
        const { data: clRows } = await db
          .from("card_labels")
          .select("card_id")
          .in("label_id", labelIds)
          .limit(60);
        const cardIds = [
          ...new Set(
            ((clRows || []) as { card_id: string }[]).map((r) => r.card_id),
          ),
        ].filter((id) => !byId.has(id));
        if (cardIds.length) {
          extraFetches.push(
            db
              .from("cards")
              .select(CARD_BUSCA_SELECT)
              .eq("archived", false)
              .in("id", cardIds)
              .limit(40)
              .then((res: { data: CardBuscaRow[] | null }) => mergeRows(res.data)),
          );
        }
      }
    }
  }

  await Promise.all(extraFetches);

  const cards = [...byId.values()];
  if (!cards.length) return [];

  // Nomes das etiquetas dos cards encontrados (para ranking + UI)
  const labelsByCard = new Map<string, string[]>();
  if (
    !isTableMissing("card_labels") &&
    !isTableMissing("board_labels") &&
    cards.length
  ) {
    const ids = cards.map((c) => c.id);
    const { data: cl, error: clErr } = await db
      .from("card_labels")
      .select("card_id, label:board_labels(nome)")
      .in("card_id", ids);
    if (clErr) {
      if (isSchemaMissingError(clErr) || isColumnMissingError(clErr)) {
        noteQueryError("card_labels", clErr);
      }
    } else {
      for (const row of (cl || []) as {
        card_id: string;
        label: { nome: string } | null;
      }[]) {
        const nome = row.label?.nome;
        if (!nome) continue;
        const arr = labelsByCard.get(row.card_id) || [];
        arr.push(nome);
        labelsByCard.set(row.card_id, arr);
      }
    }
  }

  const ranked: CardBuscaResultado[] = cards.map((c) => {
    const board_nome = c.board?.nome || "Quadro";
    const list_nome = c.list?.nome || "Lista";
    const label_nomes = labelsByCard.get(c.id) || [];
    return {
      id: c.id,
      titulo: c.titulo || "Sem título",
      board_id: c.board_id,
      board_nome,
      list_id: c.list_id,
      list_nome,
      label_nomes,
      rank: rankCardBusca(q, {
        titulo: c.titulo || "",
        descricao: c.descricao,
        board_nome,
        list_nome,
        label_nomes,
      }),
    };
  });

  ranked.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.titulo.localeCompare(b.titulo, "pt-BR");
  });

  return ranked.slice(0, limit);
}

export async function atualizarPosicaoCard(
  cardId: string,
  patch: { list_id: string; posicao: number } & Record<string, unknown>,
) {
  return supabase.from("cards").update(patch).eq("id", cardId);
}

export async function sincronizarDemandaDoCard(cardId: string) {
  return Promise.all([
    db.rpc("demanda_sync_status_do_card", { p_card_id: cardId }),
    db.rpc("fluxo_sync_status_do_card", { p_card_id: cardId }),
  ]);
}

/**
 * Persistência multi-empresa do cartão (card_empresas + fallback empresa_id).
 * Toasts / refetch ficam no caller.
 */
export async function definirEmpresasDoCard(
  cardId: string,
  empresaIds: string[],
): Promise<
  | { ok: true }
  | {
      ok: false;
      message: string;
      kind: "schema_noted" | "error" | "empresa_column";
    }
> {
  const next = empresaIds;

  if (!isTableMissing("card_empresas")) {
    const { error: delErr } = await db.from("card_empresas").delete().eq("card_id", cardId);
    if (delErr) {
      if (isSchemaMissingError(delErr)) {
        noteQueryError("card_empresas", delErr);
      } else {
        return { ok: false, message: delErr.message, kind: "error" };
      }
    } else if (next.length) {
      const { error: insErr } = await db
        .from("card_empresas")
        .insert(next.map((empresa_id) => ({ card_id: cardId, empresa_id })));
      if (insErr) {
        return { ok: false, message: insErr.message, kind: "error" };
      }
      return { ok: true };
    } else {
      // trigger syncs empresa_id → null
      return { ok: true };
    }
  }

  // Fallback legado: só empresa_id único
  const { error } = await supabase
    .from("cards")
    .update({ empresa_id: next[0] || null })
    .eq("id", cardId);
  if (error) {
    if (isColumnMissingError(error) || /empresa_id/i.test(error.message || "")) {
      return { ok: false, message: error.message, kind: "empresa_column" };
    }
    return { ok: false, message: error.message, kind: "error" };
  }
  return { ok: true };
}

export async function buscarUltimaPosicaoNaLista(listId: string) {
  const { data, error } = await supabase
    .from("cards")
    .select("posicao")
    .eq("list_id", listId)
    .eq("archived", false)
    .order("posicao", { ascending: false })
    .limit(1);
  return { data, error };
}

export async function atualizarCard(
  cardId: string,
  patch: Record<string, unknown>,
) {
  return supabase.from("cards").update(patch).eq("id", cardId).select("*").single();
}

export async function atualizarCardSemSelect(
  cardId: string,
  patch: Record<string, unknown>,
) {
  return supabase.from("cards").update(patch).eq("id", cardId);
}

export async function renomearLista(listId: string, nome: string) {
  return supabase.from("board_lists").update({ nome }).eq("id", listId).select("*").single();
}

export async function atualizarListaCor(listId: string, cor: string | null) {
  return supabase.from("board_lists").update({ cor }).eq("id", listId).select("*").single();
}

export async function atualizarListaPosicao(listId: string, posicao: number) {
  return supabase.from("board_lists").update({ posicao }).eq("id", listId);
}

/** Atualiza posições de várias etapas (reordenação). */
export async function reordenarListas(updates: { id: string; posicao: number }[]) {
  const results = await Promise.all(
    updates.map((u) => atualizarListaPosicao(u.id, u.posicao)),
  );
  const firstErr = results.find((r) => r.error)?.error;
  return { error: firstErr ?? null };
}

export async function arquivarLista(listId: string) {
  return supabase.from("board_lists").update({ archived: true }).eq("id", listId);
}

export async function arquivarCardsDaLista(listId: string) {
  return supabase.from("cards").update({ archived: true }).eq("list_id", listId);
}

export async function criarLista(opts: {
  boardId: string;
  nome: string;
  posicao: number;
}) {
  return supabase
    .from("board_lists")
    .insert({
      board_id: opts.boardId,
      nome: opts.nome,
      posicao: opts.posicao,
    })
    .select("*")
    .single();
}

export async function criarCard(opts: {
  boardId: string;
  listId: string;
  titulo: string;
  posicao: number;
  createdBy: string;
  empresaId: string | null;
  startAt?: string | null;
}) {
  return supabase
    .from("cards")
    .insert({
      board_id: opts.boardId,
      list_id: opts.listId,
      titulo: opts.titulo,
      posicao: opts.posicao,
      created_by: opts.createdBy,
      empresa_id: opts.empresaId,
      start_at: opts.startAt ?? new Date().toISOString(),
    })
    .select("*")
    .single();
}

export async function inserirEmpresaDoCard(cardId: string, empresaId: string) {
  if (isTableMissing("card_empresas")) return;
  return db.from("card_empresas").insert({
    card_id: cardId,
    empresa_id: empresaId,
  });
}

export async function adicionarMembroAoCard(cardId: string, profileId: string) {
  if (isTableMissing("card_members")) {
    return { data: null, error: null as { message?: string } | null, skipped: true as const };
  }
  const { data, error } = await db
    .from("card_members")
    .insert({ card_id: cardId, profile_id: profileId })
    .select("id, card_id, profile_id, created_at")
    .single();
  return { data, error, skipped: false as const };
}

export async function atualizarCapaBoard(boardId: string, background: string) {
  return supabase
    .from("boards")
    .update({ background })
    .eq("id", boardId)
    .select("*")
    .single();
}

/* ----------------------------------------------------------- arquivados */

export async function listarCardsArquivados(boardId: string): Promise<ArquivadosBundle> {
  const { data: cards, error } = await supabase
    .from("cards")
    .select("*")
    .eq("board_id", boardId)
    .eq("archived", true)
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const listIds = [...new Set((cards || []).map((c) => c.list_id))];
  const names: Record<string, { nome: string; archived: boolean }> = {};
  if (listIds.length) {
    const { data: ls } = await supabase
      .from("board_lists")
      .select("id, nome, archived")
      .in("id", listIds);
    for (const l of ls || []) {
      names[l.id] = { nome: l.nome, archived: l.archived };
    }
  }
  return { cards: (cards || []) as Card[], names };
}

/* ------------------------------------------------------- minhas demandas */

export async function listarMinhasTarefasChecklist(
  userId: string,
): Promise<MinhaTarefaChecklist[]> {
  const selectWithDue = `
          id, titulo, concluido, started_at, completed_at, due_at, assignee_id, checklist_id,
          checklist:card_checklists!inner(
            id, titulo, card_id,
            card:cards!inner(id, titulo, board_id, archived,
              board:boards!inner(id, nome)
            )
          )
        `;
  const selectNoDue = `
          id, titulo, concluido, started_at, completed_at, assignee_id, checklist_id,
          checklist:card_checklists!inner(
            id, titulo, card_id,
            card:cards!inner(id, titulo, board_id, archived,
              board:boards!inner(id, nome)
            )
          )
        `;

  let data: unknown = null;
  let error: { message?: string; code?: string } | null = null;
  for (const sel of [selectWithDue, selectNoDue]) {
    const res = await db
      .from("card_checklist_items")
      .select(sel)
      .eq("assignee_id", userId)
      .eq("concluido", false)
      .order("started_at", { ascending: true, nullsFirst: true });
    if (!res.error) {
      data = res.data;
      error = null;
      break;
    }
    error = res.error;
    if (!isColumnMissingError(res.error)) break;
  }

  if (error) {
    if (isColumnMissingError(error) || isSchemaMissingError(error)) {
      noteQueryError("card_checklist_items", error);
      return [];
    }
    throw error;
  }

  type Raw = {
    id: string;
    titulo: string;
    concluido: boolean;
    started_at: string | null;
    completed_at: string | null;
    due_at?: string | null;
    assignee_id: string | null;
    checklist_id: string;
    checklist: {
      id: string;
      titulo: string;
      card_id: string;
      card: {
        id: string;
        titulo: string;
        board_id: string;
        archived: boolean;
        board: { id: string; nome: string };
      };
    };
  };

  return ((data || []) as Raw[])
    .filter((r) => r.checklist?.card && !r.checklist.card.archived)
    .map((r) => ({
      id: r.id,
      titulo: r.titulo,
      concluido: r.concluido,
      started_at: r.started_at,
      completed_at: r.completed_at,
      due_at: r.due_at ?? null,
      assignee_id: r.assignee_id,
      checklist_id: r.checklist_id,
      checklist_titulo: r.checklist.titulo,
      card_id: r.checklist.card.id,
      card_titulo: r.checklist.card.titulo,
      board_id: r.checklist.card.board_id,
      board_nome: r.checklist.card.board?.nome || "Quadro",
    }));
}

export async function iniciarItemChecklist(id: string) {
  const now = new Date().toISOString();
  const { error } = await db
    .from("card_checklist_items")
    .update({ started_at: now })
    .eq("id", id);
  if (error) throw error;
}

/* -------------------------------------------------------- alertas kanban */

export async function listarAlertasKanban(userId: string): Promise<AlertaKanban[]> {
  const uid = userId;
  const hoje = startOfDay(new Date());
  const limite = addDays(hoje, 7);
  const out: AlertaKanban[] = [];

  if (!isTableMissing("card_members")) {
    const { data: memberships, error: memErr } = await db
      .from("card_members")
      .select(
        `
          card_id,
          created_at,
          card:cards!inner(
            id, titulo, due_at, completed_at, archived, board_id,
            board:boards(id, nome),
            list:board_lists(id, nome)
          )
        `,
      )
      .eq("profile_id", uid);

    if (memErr) {
      if (isColumnMissingError(memErr) || isSchemaMissingError(memErr)) {
        noteQueryError("card_members", memErr);
      }
    } else {
      type MemRow = {
        card_id: string;
        created_at: string;
        card: {
          id: string;
          titulo: string;
          due_at: string | null;
          completed_at: string | null;
          archived: boolean;
          board_id: string;
          board: { id: string; nome: string } | null;
          list: { id: string; nome: string } | null;
        } | null;
      };

      for (const row of (memberships || []) as MemRow[]) {
        const c = row.card;
        if (!c || c.archived || c.completed_at) continue;
        if (listaKanbanEhConcluida(c.list?.nome)) continue;

        if (c.due_at) {
          const due = parseISO(c.due_at);
          if (isBefore(due, addDays(limite, 1))) {
            const atrasado = isBefore(due, hoje);
            out.push({
              id: `due-${c.id}`,
              tipo: "prazo",
              titulo: c.titulo,
              detalhe: atrasado
                ? `Atrasado desde ${format(due, "d MMM", { locale: ptBR })} · ${c.board?.nome || "Quadro"}`
                : `Vence em ${format(due, "d MMM", { locale: ptBR })} · ${c.board?.nome || "Quadro"}`,
              boardId: c.board_id,
              cardId: c.id,
              urgente: atrasado || isBefore(due, addDays(hoje, 2)),
            });
          }
        }

        const added = parseISO(row.created_at);
        if (!isBefore(added, addDays(hoje, -7))) {
          out.push({
            id: `mem-${c.id}`,
            tipo: "membro",
            titulo: c.titulo,
            detalhe: `Você foi adicionado a este cartão · ${c.board?.nome || "Quadro"}`,
            boardId: c.board_id,
            cardId: c.id,
          });
        }
      }

      // Cartões já concluídos via Demanda (status) sem completed_at ainda: tira do atraso
      const cardIds = out.map((a) => a.cardId);
      if (cardIds.length) {
        const { data: dems } = await db
          .from("demandas")
          .select("card_id, status")
          .in("card_id", cardIds)
          .in("status", ["concluida", "cancelada"]);
        const doneCards = new Set(
          ((dems || []) as { card_id: string | null }[])
            .map((d) => d.card_id)
            .filter(Boolean) as string[],
        );
        if (doneCards.size) {
          for (let i = out.length - 1; i >= 0; i--) {
            if (doneCards.has(out[i].cardId) && out[i].tipo === "prazo") {
              out.splice(i, 1);
            }
          }
        }
      }
    }
  }

  if (!isTableMissing("card_checklist_items")) {
    const { data: checks, error: checkErr } = await db
      .from("card_checklist_items")
      .select(
        `
          id, titulo, created_at, started_at, due_at,
          checklist:card_checklists!inner(
            titulo,
            card:cards!inner(id, titulo, board_id, archived,
              board:boards(nome)
            )
          )
        `,
      )
      .eq("assignee_id", uid)
      .eq("concluido", false)
      .limit(40);

    if (checkErr) {
      if (isColumnMissingError(checkErr) || isSchemaMissingError(checkErr)) {
        noteQueryError("card_checklist_items", checkErr);
      }
    } else {
      type CheckRow = {
        id: string;
        titulo: string;
        created_at?: string;
        started_at: string | null;
        due_at?: string | null;
        checklist: {
          titulo: string;
          card: {
            id: string;
            titulo: string;
            board_id: string;
            archived: boolean;
            board: { nome: string } | null;
          } | null;
        } | null;
      };

      for (const it of (checks || []) as CheckRow[]) {
        const card = it.checklist?.card;
        if (!card || card.archived) continue;

        if (it.due_at) {
          const due = parseISO(it.due_at);
          if (isBefore(due, hoje)) {
            out.push({
              id: `item-due-${it.id}`,
              tipo: "prazo",
              titulo: it.titulo,
              detalhe: `Item atrasado desde ${format(due, "d MMM", { locale: ptBR })} · ${card.titulo} · ${card.board?.nome || "Quadro"}`,
              boardId: card.board_id,
              cardId: card.id,
              urgente: true,
            });
            continue;
          }
          if (isBefore(due, addDays(limite, 1))) {
            out.push({
              id: `item-due-soon-${it.id}`,
              tipo: "prazo",
              titulo: it.titulo,
              detalhe: `Item vence em ${format(due, "d MMM", { locale: ptBR })} · ${card.titulo} · ${card.board?.nome || "Quadro"}`,
              boardId: card.board_id,
              cardId: card.id,
              urgente: isBefore(due, addDays(hoje, 2)),
            });
            continue;
          }
        }

        out.push({
          id: `asg-${it.id}`,
          tipo: "atribuicao",
          titulo: it.titulo,
          detalhe: `${card.titulo} · ${card.board?.nome || "Quadro"}`,
          boardId: card.board_id,
          cardId: card.id,
        });
      }
    }
  }

  const seen = new Set<string>();
  const sorted = out.sort((a, b) => {
    if (a.urgente && !b.urgente) return -1;
    if (!a.urgente && b.urgente) return 1;
    const order = { prazo: 0, atribuicao: 1, membro: 2 };
    return order[a.tipo] - order[b.tipo];
  });

  const unique: AlertaKanban[] = [];
  for (const a of sorted) {
    const key = `${a.tipo}-${a.cardId}-${a.titulo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(a);
  }
  return unique.slice(0, 8);
}

/* ---------------------------------------------------- card detail dialog */

export async function persistirCard(cardId: string, patch: Partial<Card>) {
  const { data, error } = await supabase
    .from("cards")
    .update(patch)
    .eq("id", cardId)
    .select("*")
    .single();
  if (!error && data && (patch.list_id !== undefined || patch.completed_at !== undefined)) {
    void sincronizarDemandaDoCard(cardId);
  }
  return { data: data as Card | null, error };
}

export async function deletarEmpresasDoCard(cardId: string) {
  return db.from("card_empresas").delete().eq("card_id", cardId);
}

export async function inserirEmpresasDoCard(
  cardId: string,
  empresaIds: string[],
) {
  return db
    .from("card_empresas")
    .insert(empresaIds.map((empresa_id) => ({ card_id: cardId, empresa_id })));
}

export async function removerMembroDoCard(memberRowId: string) {
  return db.from("card_members").delete().eq("id", memberRowId);
}

export async function inserirMembroDoCard(cardId: string, profileId: string) {
  return db
    .from("card_members")
    .insert({ card_id: cardId, profile_id: profileId })
    .select("id, card_id, profile_id, created_at")
    .single();
}

export async function buscarPerfilPorId(profileId: string) {
  return db
    .from("profiles")
    .select("id, nome, email, avatar_url")
    .eq("id", profileId)
    .maybeSingle();
}

export async function removerLabelDoCard(cardId: string, labelId: string) {
  return db.from("card_labels").delete().eq("card_id", cardId).eq("label_id", labelId);
}

export async function adicionarLabelAoCard(cardId: string, labelId: string) {
  return db.from("card_labels").insert({ card_id: cardId, label_id: labelId });
}

export async function criarLabelDoBoard(opts: {
  boardId: string;
  nome: string;
  cor: string;
}) {
  return db
    .from("board_labels")
    .insert({
      board_id: opts.boardId,
      nome: opts.nome,
      cor: opts.cor,
    })
    .select("*")
    .single();
}

export async function criarChecklist(opts: {
  cardId: string;
  titulo: string;
  posicao: number;
}) {
  return db
    .from("card_checklists")
    .insert({
      card_id: opts.cardId,
      titulo: opts.titulo,
      posicao: opts.posicao,
    })
    .select("*")
    .single();
}

export async function renomearChecklist(id: string, titulo: string) {
  return db.from("card_checklists").update({ titulo }).eq("id", id);
}

export async function deletarChecklist(id: string) {
  return db.from("card_checklists").delete().eq("id", id);
}

export async function criarItemChecklist(opts: {
  checklistId: string;
  titulo: string;
  posicao: number;
}) {
  return db
    .from("card_checklist_items")
    .insert({
      checklist_id: opts.checklistId,
      titulo: opts.titulo,
      posicao: opts.posicao,
    })
    .select("*")
    .single();
}

export async function atualizarItemChecklist(
  itemId: string,
  patch: Record<string, unknown>,
) {
  return db
    .from("card_checklist_items")
    .update(patch)
    .eq("id", itemId)
    .select("*")
    .single();
}

export async function atualizarItemChecklistSemSelect(
  itemId: string,
  patch: Record<string, unknown>,
) {
  return db.from("card_checklist_items").update(patch).eq("id", itemId);
}

export async function deletarItemChecklist(itemId: string) {
  return db.from("card_checklist_items").delete().eq("id", itemId);
}

export async function criarComentario(opts: {
  cardId: string;
  authorId: string;
  corpo: string;
  /** Resposta a outro comentário (raiz de 1 nível). */
  parentId?: string | null;
}) {
  const row: Record<string, unknown> = {
    card_id: opts.cardId,
    author_id: opts.authorId,
    corpo: opts.corpo,
  };
  if (opts.parentId) row.parent_id = opts.parentId;
  return db
    .from("card_comments")
    .insert(row)
    .select(
      "id, card_id, author_id, parent_id, corpo, created_at, author:profiles(id, nome, avatar_url)",
    )
    .single();
}

export async function deletarComentario(id: string) {
  return db.from("card_comments").delete().eq("id", id);
}

export async function uploadAnexoStorage(path: string, file: File) {
  return supabase.storage.from(KANBAN_BUCKET).upload(path, file, { upsert: false });
}

export async function inserirAnexoCard(opts: {
  cardId: string;
  nome: string;
  storagePath: string;
  mimeType: string | null;
  tamanho: number;
  uploadedBy: string;
}) {
  return db
    .from("card_attachments")
    .insert({
      card_id: opts.cardId,
      nome: opts.nome,
      url: null,
      storage_path: opts.storagePath,
      mime_type: opts.mimeType,
      tamanho: opts.tamanho,
      uploaded_by: opts.uploadedBy,
    })
    .select("*")
    .single();
}

export async function removerAnexoStorage(storagePath: string) {
  return supabase.storage.from(KANBAN_BUCKET).remove([storagePath]);
}

export async function deletarAnexoCard(id: string) {
  return db.from("card_attachments").delete().eq("id", id);
}

function isInvalidJwtError(err: unknown): boolean {
  const e = err as { message?: string; code?: string; statusCode?: string | number } | null;
  const msg = String(e?.message || err || "");
  const code = String(e?.code || e?.statusCode || "");
  return /InvalidJWT|exp.?claim|JWT expired|token is expired/i.test(msg + " " + code);
}

async function refreshAuthSessionOnce(): Promise<boolean> {
  const { error } = await supabase.auth.refreshSession();
  return !error;
}

/** Upload storage + insert row + signed URL (lógica de uploadAttachmentRow). */
export async function uploadAnexoDoCard(opts: {
  boardId: string;
  cardId: string;
  file: File;
  uploadedBy: string;
}): Promise<(CardAttachment & { downloadUrl: string | null }) | null> {
  const safeName = opts.file.name.replace(/[^\w.-]+/g, "_");
  const path = `${opts.boardId}/${opts.cardId}/${Date.now()}-${safeName}`;

  let { error: upErr } = await uploadAnexoStorage(path, opts.file);
  if (upErr && isInvalidJwtError(upErr) && (await refreshAuthSessionOnce())) {
    ({ error: upErr } = await uploadAnexoStorage(path, opts.file));
  }
  if (upErr) throw upErr;

  let { data, error } = await inserirAnexoCard({
    cardId: opts.cardId,
    nome: opts.file.name,
    storagePath: path,
    mimeType: opts.file.type || null,
    tamanho: opts.file.size,
    uploadedBy: opts.uploadedBy,
  });
  if (error && isInvalidJwtError(error) && (await refreshAuthSessionOnce())) {
    ({ data, error } = await inserirAnexoCard({
      cardId: opts.cardId,
      nome: opts.file.name,
      storagePath: path,
      mimeType: opts.file.type || null,
      tamanho: opts.file.size,
      uploadedBy: opts.uploadedBy,
    }));
  }
  if (error) throw error;
  const row = data as CardAttachment;

  let downloadUrl = await signedUrlForKanbanPath(path);
  if (!downloadUrl && (await refreshAuthSessionOnce())) {
    downloadUrl = await signedUrlForKanbanPath(path);
  }
  return { ...row, downloadUrl };
}

export async function arquivarCard(cardId: string) {
  return supabase.from("cards").update({ archived: true }).eq("id", cardId);
}


/* -------------------------------------------------------- archive / restore */

export async function restoreArchivedCard(
  card: Card,
  activeLists: { id: string; nome: string }[],
): Promise<{ card: Card; listName: string; movedFromArchivedList: boolean } | { error: string }> {
  const targetId = listIdForRestore(
    card.list_id,
    activeLists.map((l) => l.id),
  );
  if (!targetId) {
    return { error: "Crie uma etapa no quadro antes de recuperar o cartão." };
  }

  const { data: listCards, error: posErr } = await supabase
    .from("cards")
    .select("posicao")
    .eq("list_id", targetId)
    .eq("archived", false)
    .order("posicao", { ascending: false })
    .limit(1);
  if (posErr) return { error: posErr.message };

  const last = listCards?.[0]?.posicao ?? null;
  const posicao = midPosition(last, null);
  const { data, error } = await supabase
    .from("cards")
    .update({ archived: false, list_id: targetId, posicao })
    .eq("id", card.id)
    .select("*")
    .single();
  if (error || !data) return { error: error?.message || "Não foi possível recuperar." };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  void (supabase as any).rpc("demanda_sync_status_do_card", { p_card_id: card.id });

  const listName = activeLists.find((l) => l.id === targetId)?.nome || "a etapa";
  return {
    card: data,
    listName,
    movedFromArchivedList: targetId !== card.list_id,
  };
}

/* ----------------------------------------------------------- etiquetas etapa */

/** Nomes de etapa (além das colunas do quadro). */
const ETAPA_FIXAS = new Set([
  "concluido",
  "concluidos",
  "feito",
  "done",
  "publicado",
  "saiu",
  "em andamento",
  "andamento",
  "programado",
  "programada",
  "aguardando",
  "revisao",
  "backlog",
  "a fazer",
  "todo",
  "doing",
  "review",
  "aprovado",
  "aprovada",
]);

export function normalizeEtiquetaNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\uFE0F/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isEtapaLabel(labelNome: string, listNames: string[]): boolean {
  const key = normalizeEtiquetaNome(labelNome);
  if (!key) return false;
  if (listNames.some((n) => normalizeEtiquetaNome(n) === key)) return true;
  if (ETAPA_FIXAS.has(key)) return true;
  return /^(conclu|feito|done|publicado|saiu)/.test(key) && key.split(" ").length <= 2;
}

function colorForEtapa(listName: string): string {
  if (listaKanbanEhConcluida(listName)) return "#61BD4F";
  const key = normalizeEtiquetaNome(listName);
  if (/(andament|doing)/.test(key)) return "#F2D600";
  if (/program/.test(key)) return "#00C2E0";
  if (/aguard|wait/.test(key)) return "#FF9F1A";
  if (/revis|review/.test(key)) return "#C377E0";
  return "#5BA4CF";
}

function findLabelForList(labels: BoardLabel[], listName: string): BoardLabel | undefined {
  const key = normalizeEtiquetaNome(listName);
  return labels.find((l) => normalizeEtiquetaNome(l.nome) === key);
}

/**
 * Troca as etiquetas de etapa ao mover o cartão: tira “Em andamento”,
 * “Programado” etc. e deixa a da coluna atual. Etiquetas de assunto
 * (Prioridade, Design…) permanecem.
 */
export async function syncCardEtapaLabels(opts: {
  cardId: string;
  boardId: string;
  listName: string;
  listNames: string[];
  boardLabels: BoardLabel[];
  currentLabelIds: string[];
}): Promise<{ boardLabels: BoardLabel[]; labelIds: string[] } | { error: string }> {
  if (isTableMissing("board_labels") || isTableMissing("card_labels")) {
    return { boardLabels: opts.boardLabels, labelIds: opts.currentLabelIds };
  }

  const { cardId, boardId, listName, listNames } = opts;
  let boardLabels = [...opts.boardLabels];
  const etapaIds = new Set(
    boardLabels.filter((l) => isEtapaLabel(l.nome, listNames)).map((l) => l.id),
  );

  const kept = opts.currentLabelIds.filter((id) => !etapaIds.has(id));
  const toRemove = opts.currentLabelIds.filter((id) => etapaIds.has(id));

  for (const labelId of toRemove) {
    const { error } = await db
      .from("card_labels")
      .delete()
      .eq("card_id", cardId)
      .eq("label_id", labelId);
    if (error) return { error: error.message };
  }

  let dest = findLabelForList(boardLabels, listName);
  if (!dest) {
    const { data, error } = await db
      .from("board_labels")
      .insert({
        board_id: boardId,
        nome: listName,
        cor: colorForEtapa(listName),
      })
      .select("*")
      .single();
    if (error || !data) return { error: error?.message || "Não foi possível criar a etiqueta da etapa." };
    dest = data as BoardLabel;
    boardLabels = [...boardLabels, dest];
  }

  const { error: insErr } = await db
    .from("card_labels")
    .insert({ card_id: cardId, label_id: dest.id });
  if (insErr && !/duplicate|unique/i.test(insErr.message || "")) {
    return { error: insErr.message };
  }

  const labelIds = kept.includes(dest.id) ? kept : [...kept, dest.id];
  return { boardLabels, labelIds };
}

/* ----------------------------------------------------------- card extras */

export const KANBAN_BUCKET = "kanban-anexos";
export const SIGNED_URL_TTL_SEC = 60 * 60;
export const EXTRAS_CACHE_TTL_MS = 60_000;

export type AttachmentWithLink = CardAttachment & { downloadUrl: string | null };
export type ChecklistWithItems = Checklist & { items: ChecklistItem[] };

export type ExtrasBundle = {
  members: CardMemberRow[];
  labelIds: string[];
  checklists: ChecklistWithItems[];
  comments: CardComment[];
  attachments: AttachmentWithLink[];
  schemaMissing: boolean;
  ts: number;
};

/**
 * Resultado vindo da rede.
 * members / labelIds = null quando a busca falhou: o dialog mantém o que já
 * está na tela (mesmo comportamento de antes).
 */
export type FetchedExtras = Omit<ExtrasBundle, "members" | "labelIds" | "ts"> & {
  members: CardMemberRow[] | null;
  labelIds: string[] | null;
  hadError: boolean;
};

type Result<T> = { value: T; ok: boolean };

/** Cache em memória por cartão (60s). Atualizado pelo dialog a cada edição. */
export const cardExtrasCache = new Map<string, ExtrasBundle>();

/** Buscas em andamento: hover + abertura do dialog reaproveitam a mesma promessa. */
const inflight = new Map<string, Promise<FetchedExtras>>();

export function getFreshExtras(cardId: string): ExtrasBundle | null {
  const cached = cardExtrasCache.get(cardId);
  if (!cached) return null;
  return Date.now() - cached.ts < EXTRAS_CACHE_TTL_MS ? cached : null;
}

export function invalidateCardExtras(cardId?: string) {
  if (cardId) cardExtrasCache.delete(cardId);
  else cardExtrasCache.clear();
}

/** Alias usado por notificações / ajuda. */
export const invalidateCardExtrasCache = invalidateCardExtras;

const byPosicao = (a: { posicao?: number | null }, b: { posicao?: number | null }) =>
  (a.posicao ?? 0) - (b.posicao ?? 0);

/* ---------------------------------------------------------------- buscas */

async function fetchMembers(cardId: string): Promise<Result<CardMemberRow[] | null>> {
  if (isTableMissing("card_members")) return { value: [], ok: true };
  const res = await db
    .from("card_members")
    .select("id, card_id, profile_id, created_at, profile:profiles(id, nome, email, avatar_url)")
    .eq("card_id", cardId);
  if (res.error) {
    noteQueryError("card_members", res.error);
    return { value: null, ok: false };
  }
  return { value: (res.data || []) as CardMemberRow[], ok: true };
}

async function fetchLabelIds(cardId: string): Promise<Result<string[] | null>> {
  if (isTableMissing("card_labels")) return { value: [], ok: true };
  const res = await db.from("card_labels").select("label_id").eq("card_id", cardId);
  if (res.error) {
    noteQueryError("card_labels", res.error);
    return { value: null, ok: false };
  }
  return {
    value: ((res.data || []) as { label_id: string }[]).map((r) => r.label_id),
    ok: true,
  };
}

async function fetchChecklists(cardId: string): Promise<Result<ChecklistWithItems[]>> {
  if (isTableMissing("card_checklists")) return { value: [], ok: true };

  // 1 query: checklists + itens aninhados (embed do PostgREST pela FK checklist_id)
  const embed = await db
    .from("card_checklists")
    .select("*, items:card_checklist_items(*)")
    .eq("card_id", cardId)
    .order("posicao", { ascending: true });

  if (!embed.error) {
    const rows = (embed.data || []) as (Checklist & { items?: ChecklistItem[] })[];
    return {
      value: rows.map((c) => ({ ...c, items: [...(c.items || [])].sort(byPosicao) })),
      ok: true,
    };
  }

  // Fallback: forma antiga em 2 queries (ex.: FK não reconhecida pelo PostgREST)
  const clRes = await db
    .from("card_checklists")
    .select("*")
    .eq("card_id", cardId)
    .order("posicao", { ascending: true });
  if (clRes.error) {
    noteQueryError("card_checklists", clRes.error);
    return { value: [], ok: false };
  }
  const cls = (clRes.data || []) as Checklist[];
  if (!cls.length) return { value: [], ok: true };

  const itRes = await db
    .from("card_checklist_items")
    .select("*")
    .in(
      "checklist_id",
      cls.map((c) => c.id),
    )
    .order("posicao", { ascending: true });
  if (itRes.error) noteQueryError("card_checklist_items", itRes.error);

  const byCl = new Map<string, ChecklistItem[]>();
  for (const it of (itRes.data || []) as ChecklistItem[]) {
    const arr = byCl.get(it.checklist_id) || [];
    arr.push(it);
    byCl.set(it.checklist_id, arr);
  }
  return {
    value: cls.map((c) => ({ ...c, items: byCl.get(c.id) || [] })),
    ok: !itRes.error,
  };
}

async function fetchComments(cardId: string): Promise<Result<CardComment[]>> {
  if (isTableMissing("card_comments")) return { value: [], ok: true };
  let res = await db
    .from("card_comments")
    .select(
      "id, card_id, author_id, parent_id, corpo, created_at, author:profiles(id, nome, avatar_url)",
    )
    .eq("card_id", cardId)
    .order("created_at", { ascending: true });
  // Banco sem parent_id ainda (SQL não aplicado) — cai no select antigo.
  if (
    res.error &&
    /parent_id|column .+ does not exist|PGRST204|42703/i.test(res.error.message || "")
  ) {
    res = await db
      .from("card_comments")
      .select(
        "id, card_id, author_id, corpo, created_at, author:profiles(id, nome, avatar_url)",
      )
      .eq("card_id", cardId)
      .order("created_at", { ascending: true });
  }
  if (res.error) {
    noteQueryError("card_comments", res.error);
    return { value: [], ok: false };
  }
  return { value: (res.data || []) as CardComment[], ok: true };
}

/** Anexos SEM signed URL: o link é resolvido depois, sem segurar o spinner. */
async function fetchAttachments(cardId: string): Promise<Result<AttachmentWithLink[]>> {
  if (isTableMissing("card_attachments")) return { value: [], ok: true };
  const res = await db
    .from("card_attachments")
    .select("*")
    .eq("card_id", cardId)
    .order("created_at", { ascending: false });
  if (res.error) {
    noteQueryError("card_attachments", res.error);
    return { value: [], ok: false };
  }
  return {
    value: ((res.data || []) as CardAttachment[]).map((a) => ({
      ...a,
      downloadUrl: a.url ?? null,
    })),
    ok: true,
  };
}

function settled<T>(r: PromiseSettledResult<Result<T>>, fallback: T): Result<T> {
  return r.status === "fulfilled" ? r.value : { value: fallback, ok: false };
}

async function fetchCardExtrasRaw(cardId: string): Promise<FetchedExtras> {
  const [m, l, c, cm, at] = await Promise.allSettled([
    fetchMembers(cardId),
    fetchLabelIds(cardId),
    fetchChecklists(cardId),
    fetchComments(cardId),
    fetchAttachments(cardId),
  ]);

  const members = settled(m, null);
  const labels = settled(l, null);
  const checklists = settled(c, [] as ChecklistWithItems[]);
  const comments = settled(cm, [] as CardComment[]);
  const attachments = settled(at, [] as AttachmentWithLink[]);

  return {
    members: members.value,
    labelIds: labels.value,
    checklists: checklists.value,
    comments: comments.value,
    attachments: attachments.value,
    schemaMissing: isKanbanDetailSchemaMissing(),
    hadError: ![members, labels, checklists, comments, attachments].every((r) => r.ok),
  };
}

export function fetchCardExtras(cardId: string): Promise<FetchedExtras> {
  const existing = inflight.get(cardId);
  if (existing) return existing;
  const p = fetchCardExtrasRaw(cardId).finally(() => inflight.delete(cardId));
  inflight.set(cardId, p);
  return p;
}

/* --------------------------------------------------------- signed URLs */

export async function signedUrlForKanbanPath(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(KANBAN_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SEC);
  if (error) {
    console.warn("kanban-anexos signed url:", error.message);
    return null;
  }
  return data?.signedUrl ?? null;
}

/**
 * Extrai `storage_path` de URL do bucket privado kanban-anexos
 * (sign / authenticated / public), inclusive com token já expirado.
 */
export function extractKanbanAnexoPath(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const base =
      typeof window !== "undefined" ? window.location.origin : "https://local.invalid";
    const u = new URL(href, base);
    const m = u.pathname.match(
      /\/storage\/v1\/object\/(?:sign|authenticated|public)\/kanban-anexos\/(.+)$/i,
    );
    if (!m?.[1]) return null;
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/** Troca URLs assinadas do bucket pelo caminho, para comparar HTML sem o token. */
export function kanbanRichHtmlEquivalent(a: string, b: string): boolean {
  const canon = (html: string) =>
    html.replace(/https?:\/\/[^\s"'<>]+/gi, (url) => {
      const path = extractKanbanAnexoPath(url);
      return path ? `kanban-anexo:${path}` : url;
    });
  return canon(a) === canon(b);
}

function signedUrlStillFresh(url: string): boolean {
  try {
    const token = new URL(url).searchParams.get("token");
    if (!token) return false;
    const part = token.split(".")[1];
    if (!part) return false;
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(json) as { exp?: number };
    return typeof payload.exp === "number" && payload.exp * 1000 > Date.now() + 60_000;
  } catch {
    return false;
  }
}

const kanbanSignedCache = new Map<string, { url: string; until: number }>();
const SIGNED_CACHE_MS = 50 * 60 * 1000;

async function signedUrlsCached(paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const out = new Map<string, string>();
  const missing: string[] = [];
  for (const path of paths) {
    const hit = kanbanSignedCache.get(path);
    if (hit && hit.until > now) out.set(path, hit.url);
    else missing.push(path);
  }
  if (!missing.length) return out;

  const { data, error } = await supabase.storage
    .from(KANBAN_BUCKET)
    .createSignedUrls(missing, SIGNED_URL_TTL_SEC);
  if (error || !data) {
    console.warn("kanban-anexos signed urls:", error?.message);
    return out;
  }
  missing.forEach((path, i) => {
    const row = data.find((item) => item.path === path) ?? data[i];
    if (!row?.signedUrl || row.error) return;
    kanbanSignedCache.set(path, { url: row.signedUrl, until: now + SIGNED_CACHE_MS });
    out.set(path, row.signedUrl);
  });
  return out;
}

/**
 * Troca `src` de imagens do bucket por URL assinada ainda válida.
 * O HTML gravado no cartão guarda o link de 1h; a leitura precisa de um novo.
 */
export async function resignKanbanImagesInHtml(html: string): Promise<string> {
  if (!html || !html.includes("<img") || typeof document === "undefined") return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const pending: { img: HTMLImageElement; path: string }[] = [];
  for (const img of template.content.querySelectorAll("img")) {
    const src = img.getAttribute("src");
    const path = extractKanbanAnexoPath(src);
    if (!path || (src && signedUrlStillFresh(src))) continue;
    pending.push({ img, path });
  }
  if (!pending.length) return html;
  const urls = await signedUrlsCached([...new Set(pending.map((item) => item.path))]);
  let changed = false;
  for (const item of pending) {
    const url = urls.get(item.path);
    if (!url) continue;
    item.img.setAttribute("src", url);
    const parent = item.img.parentElement;
    if (parent?.tagName === "A" && extractKanbanAnexoPath(parent.getAttribute("href"))) {
      parent.setAttribute("href", url);
    }
    changed = true;
  }
  return changed ? template.innerHTML : html;
}

export type OpenKanbanAnexoResult = "opened" | "failed" | "not_kanban";

function openTab(url: string): Window | null {
  const win = window.open(url, "_blank", "noopener,noreferrer");
  return win;
}

/** Aba aberta no clique, antes de qualquer await — senão o navegador bloqueia. */
function openTabForLater(): Window | null {
  const win = window.open("about:blank", "_blank");
  if (win) {
    try {
      win.opener = null;
    } catch {
      /* ignore */
    }
  }
  return win;
}

function showInTab(win: Window | null, url: string) {
  if (win && !win.closed) {
    win.location.replace(url);
    return;
  }
  openTab(url);
}

/**
 * Abre anexo do quadro ou uma URL https. A janela abre no próprio clique.
 * `storagePath` cobre a lista de Anexos quando o link assinado já venceu.
 */
export function openKanbanAttachment(opts: {
  href?: string | null;
  storagePath?: string | null;
}): void {
  const href = opts.href || null;
  const path = opts.storagePath || extractKanbanAnexoPath(href);
  if (href && path && signedUrlStillFresh(href)) {
    openTab(href);
    return;
  }
  if (href && !path && /^(https?:|blob:)/i.test(href)) {
    openTab(href);
    return;
  }
  if (!path) {
    toast.error("Não foi possível abrir o anexo. Tente de novo.");
    return;
  }
  const pending = openTabForLater();
  void (async () => {
    let url = await signedUrlForKanbanPath(path);
    if (!url) {
      await supabase.auth.refreshSession();
      url = await signedUrlForKanbanPath(path);
    }
    if (!url) {
      pending?.close();
      toast.error("Não foi possível abrir o anexo. Tente de novo.");
      return;
    }
    showInTab(pending, url);
  })();
}

/**
 * Se o href for anexo do kanban-anexos, gera signed URL fresca e abre em nova aba.
 * Cobre links gravados no HTML do comentário cujo JWT de 1h já expirou.
 * A aba é aberta antes do await para não cair no bloqueio de pop-up.
 */
export async function openKanbanAnexoHref(
  href: string | null | undefined,
): Promise<OpenKanbanAnexoResult> {
  const path = extractKanbanAnexoPath(href);
  if (!path) return "not_kanban";

  if (href && signedUrlStillFresh(href)) {
    openTab(href);
    return "opened";
  }

  const pending = openTabForLater();
  let url = await signedUrlForKanbanPath(path);
  if (!url) {
    await supabase.auth.refreshSession();
    url = await signedUrlForKanbanPath(path);
  }
  if (!url) {
    pending?.close();
    return "failed";
  }
  showInTab(pending, url);
  return "opened";
}

const needsSigning = (a: AttachmentWithLink) =>
  !!a.storage_path && (!a.downloadUrl || a.downloadUrl === a.url);

/** Assina todos os anexos pendentes numa única chamada. Devolve o mesmo array se não houver nada a fazer. */
export async function signAttachmentLinks(
  rows: AttachmentWithLink[],
): Promise<AttachmentWithLink[]> {
  const pending = rows.filter(needsSigning);
  if (!pending.length) return rows;

  const paths = pending.map((a) => a.storage_path as string);
  const { data, error } = await supabase.storage
    .from(KANBAN_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SEC);
  if (error || !data) {
    console.warn("kanban-anexos signed urls:", error?.message);
    return rows;
  }

  const byPath = new Map<string, string>();
  for (const d of data) {
    if (d.path && d.signedUrl && !d.error) byPath.set(d.path, d.signedUrl);
  }
  if (!byPath.size) return rows;

  return rows.map((a) =>
    a.storage_path && byPath.has(a.storage_path)
      ? { ...a, downloadUrl: byPath.get(a.storage_path)! }
      : a,
  );
}

/* ------------------------------------------------------------ prefetch */

/** Chamar no hover / pointerdown do card no quadro. */
export function prefetchCardExtras(cardId: string) {
  if (!cardId || getFreshExtras(cardId) || inflight.has(cardId)) return;
  void fetchCardExtras(cardId)
    .then(async (res) => {
      // Só guarda no cache se veio tudo certo, para não fixar dado incompleto por 60s
      if (res.hadError || !res.members || !res.labelIds) return;
      const attachments = await signAttachmentLinks(res.attachments);
      // Se o dialog já abriu e gravou algo mais novo, não sobrescreve
      if (getFreshExtras(cardId)) return;
      cardExtrasCache.set(cardId, {
        members: res.members,
        labelIds: res.labelIds,
        checklists: res.checklists,
        comments: res.comments,
        attachments,
        schemaMissing: res.schemaMissing,
        ts: Date.now(),
      });
    })
    .catch(() => {});
}

let editorsPrefetched = false;

/** Baixa os chunks do TipTap antes de precisar (mesmo specifier do lazy = mesmo chunk). */
export function prefetchKanbanEditors() {
  if (editorsPrefetched) return;
  editorsPrefetched = true;
  void import("@/components/kanban/CardRichTextEditor");
  void import("@/components/kanban/CommentRichTextEditor");
}


/* --------------------------------------------------------------- Quadros */

export type TeamMemberWithProfile = Tables<"team_members"> & {
  profiles?: { nome: string | null; email: string | null } | null;
};

export async function fetchTeamsAndMemberships(userId: string, isAdmin: boolean) {
  const [tRes, mRes] = await Promise.all([
    supabase.from("teams").select("*").order("nome"),
    supabase
      .from("team_members")
      .select("*, profiles(nome, email)")
      .eq("profile_id", userId),
  ]);
  if (tRes.error) toast.error(tRes.error.message);
  const memberships = (mRes.data as TeamMemberWithProfile[]) || [];
  let teams = (tRes.data || []) as Tables<"teams">[];
  if (!isAdmin) {
    const allowed = new Set(memberships.map((m) => m.team_id));
    teams = teams.filter((t) => allowed.has(t.id));
  }
  return { teams, memberships };
}

export async function fetchTeamBoards(teamId: string): Promise<Board[]> {
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("team_id", teamId)
    .eq("archived", false)
    .order("updated_at", { ascending: false });
  if (error) toast.error(error.message);
  return data || [];
}

export async function criarTime(opts: {
  nome: string;
  slug: string;
  descricao: string | null;
  createdBy: string;
}) {
  return supabase
    .from("teams")
    .insert({
      nome: opts.nome,
      slug: opts.slug,
      descricao: opts.descricao,
      created_by: opts.createdBy,
    })
    .select("*")
    .single();
}

export async function criarBoard(opts: {
  teamId: string;
  nome: string;
  descricao: string | null;
  createdBy: string;
}) {
  return supabase
    .from("boards")
    .insert({
      team_id: opts.teamId,
      nome: opts.nome,
      descricao: opts.descricao,
      created_by: opts.createdBy,
    })
    .select("*")
    .single();
}

export async function buscarPerfilPorEmail(email: string) {
  return supabase
    .from("profiles")
    .select("id, email, nome")
    .eq("email", email)
    .maybeSingle();
}

export async function adicionarMembroAoTime(opts: {
  teamId: string;
  profileId: string;
  role?: string;
}) {
  return supabase.from("team_members").insert({
    team_id: opts.teamId,
    profile_id: opts.profileId,
    role: opts.role ?? "member",
  });
}

/** Cards com prazo no intervalo — para o calendário Marketing (filtro por empresa). */
export async function listarCardsComPrazoCalendario(opts: {
  inicio: string;
  fim: string;
  empresaId: string | null;
}): Promise<
  {
    id: string;
    titulo: string;
    due_at: string;
    board_id: string;
    empresa_id: string | null;
    empresaIds: string[];
  }[]
> {
  if (isTableMissing("cards")) return [];
  const { data, error } = await db
    .from("cards")
    .select(
      `
      id, titulo, due_at, board_id, empresa_id, archived, completed_at,
      empresas:card_empresas(empresa_id)
    `,
    )
    .not("due_at", "is", null)
    .eq("archived", false)
    .is("completed_at", null)
    .gte("due_at", `${opts.inicio}T00:00:00`)
    .lte("due_at", `${opts.fim}T23:59:59`)
    .limit(400);

  if (error) {
    // card_empresas pode não existir — retry sem join
    if (/card_empresas|empresas|relationship/i.test(String(error.message || ""))) {
      const retry = await db
        .from("cards")
        .select("id, titulo, due_at, board_id, empresa_id, archived, completed_at")
        .not("due_at", "is", null)
        .eq("archived", false)
        .is("completed_at", null)
        .gte("due_at", `${opts.inicio}T00:00:00`)
        .lte("due_at", `${opts.fim}T23:59:59`)
        .limit(400);
      if (retry.error) {
        noteQueryError("cards", retry.error);
        return [];
      }
      return ((retry.data || []) as {
        id: string;
        titulo: string;
        due_at: string;
        board_id: string;
        empresa_id: string | null;
      }[])
        .filter((c) => !opts.empresaId || c.empresa_id === opts.empresaId)
        .map((c) => ({
          ...c,
          empresaIds: c.empresa_id ? [c.empresa_id] : [],
        }));
    }
    noteQueryError("cards", error);
    return [];
  }

  return ((data || []) as {
    id: string;
    titulo: string;
    due_at: string;
    board_id: string;
    empresa_id: string | null;
    empresas?: { empresa_id: string }[] | null;
  }[])
    .map((c) => {
      const fromJoin = (c.empresas || []).map((e) => e.empresa_id).filter(Boolean);
      const empresaIds = fromJoin.length
        ? fromJoin
        : c.empresa_id
          ? [c.empresa_id]
          : [];
      return {
        id: c.id,
        titulo: c.titulo,
        due_at: c.due_at,
        board_id: c.board_id,
        empresa_id: c.empresa_id,
        empresaIds,
      };
    })
    .filter(
      (c) =>
        !opts.empresaId ||
        c.empresaIds.includes(opts.empresaId) ||
        c.empresa_id === opts.empresaId,
    );
}

