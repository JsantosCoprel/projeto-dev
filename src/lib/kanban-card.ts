import { civilDateKeyInMarketingTz } from "@/lib/calendarDate";

export type BoardLabel = {
  id: string;
  board_id: string;
  nome: string;
  cor: string;
  created_at: string;
};

export type CardLabelLink = {
  card_id: string;
  label_id: string;
};

export type CardMemberRow = {
  id: string;
  card_id: string;
  profile_id: string;
  created_at: string;
  profile?: {
    id: string;
    nome: string | null;
    email: string | null;
    avatar_url: string | null;
  } | null;
};

export type Checklist = {
  id: string;
  card_id: string;
  titulo: string;
  posicao: number;
  created_at: string;
};

export type ChecklistItem = {
  id: string;
  checklist_id: string;
  titulo: string;
  concluido: boolean;
  posicao: number;
  /** Responsável pelo item (pode diferir do cartão). */
  assignee_id?: string | null;
  /** Início do cronômetro (botão Iniciar) — não é o prazo. */
  started_at?: string | null;
  completed_at?: string | null;
  /** Prazo de entrega do item (compromisso). Independente de started_at. */
  due_at?: string | null;
};

/** Item aberto com due_at no passado. */
export function itemChecklistAtrasado(
  item: Pick<ChecklistItem, "due_at" | "concluido">,
  agora: Date = new Date(),
): boolean {
  if (item.concluido || !item.due_at) return false;
  const t = Date.parse(item.due_at);
  return Number.isFinite(t) && t < agora.getTime();
}

/** Concluiu até o prazo (ou sem prazo → null). */
export function itemConcluiuNoPrazo(
  item: Pick<ChecklistItem, "due_at" | "completed_at">,
): boolean | null {
  if (!item.due_at || !item.completed_at) return null;
  return Date.parse(item.completed_at) <= Date.parse(item.due_at);
}

/** Erro típico quando a coluna ainda não existe no projeto (SQL pendente). */
export function isColumnMissingError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  const msg = String(e.message || "");
  return (
    e.code === "PGRST204" ||
    e.code === "42703" ||
    /Could not find the .+ column|column .+ does not exist/i.test(msg)
  );
}

export type CardComment = {
  id: string;
  card_id: string;
  author_id: string;
  /** Comentário raiz desta resposta (1 nível). Null = raiz. */
  parent_id?: string | null;
  corpo: string;
  created_at: string;
  author?: {
    id: string;
    nome: string | null;
    avatar_url: string | null;
  } | null;
};

export type TeamMemberOption = {
  profile_id: string;
  nome: string | null;
  email: string | null;
  avatar_url: string | null;
};

export type CardAttachment = {
  id: string;
  card_id: string;
  nome: string;
  url: string;
  storage_path: string | null;
  mime_type: string | null;
  tamanho: number | null;
  uploaded_by: string | null;
  created_at: string;
};

export const COVER_COLORS = [
  "#61BD4F",
  "#F2D600",
  "#FF9F1A",
  "#EB5A46",
  "#C377E0",
  "#0079BF",
  "#00C2E0",
  "#51E898",
  "#FF78CB",
  "#344563",
];

/** Capas / fundos do quadro (campo boards.background). */
/** Paleta de cabeçalho de etapa (estilo Trello). */
export const LIST_HEADER_COLORS: string[] = [
  "#7c3aed",
  "#2563eb",
  "#0f172a",
  "#b45309",
  "#64748b",
  "#059669",
  "#dc2626",
  "#db2777",
  "#0891b2",
  "#ca8a04",
];

/** 7 cores estáveis para etapas sem cor salva (protótipo quadro2). */
export const LIST_COLUMN_PALETTE: string[] = [
  "#7A4FC9",
  "#2F6FD0",
  "#14866B",
  "#5B8C2A",
  "#C26A12",
  "#D23B5E",
  "#8A86B5",
];

/** Cor derivada estável a partir do id da coluna. */
export function deriveListColumnColor(listId: string): string {
  let h = 0;
  for (let i = 0; i < listId.length; i++) h = (h * 31 + listId.charCodeAt(i)) >>> 0;
  return LIST_COLUMN_PALETTE[h % LIST_COLUMN_PALETTE.length]!;
}

export const BOARD_BACKGROUNDS: { id: string; label: string; css: string }[] = [
  {
    id: "preto",
    label: "Preto",
    css: "linear-gradient(180deg, #000000 0%, #05070b 100%)",
  },
  {
    id: "light",
    label: "Claro",
    css: "linear-gradient(180deg, #f4f4f8 0%, #eeedf4 100%)",
  },
  {
    id: "navy",
    label: "Navy Coprel",
    css: "linear-gradient(135deg, #1b1464 0%, #241c78 45%, #120d47 100%)",
  },
  {
    id: "ocean",
    label: "Oceano",
    css: "linear-gradient(135deg, #0b3d91 0%, #0077b6 50%, #023e8a 100%)",
  },
  {
    id: "forest",
    label: "Floresta",
    css: "linear-gradient(135deg, #1b4332 0%, #2d6a4f 50%, #081c15 100%)",
  },
  {
    id: "sunset",
    label: "Entardecer",
    css: "linear-gradient(135deg, #7c2d12 0%, #c2410c 45%, #431407 100%)",
  },
  {
    id: "graphite",
    label: "Grafite",
    css: "linear-gradient(135deg, #1f2937 0%, #374151 50%, #111827 100%)",
  },
  {
    id: "violet",
    label: "Violeta",
    css: "linear-gradient(135deg, #4c1d95 0%, #6d28d9 50%, #2e1065 100%)",
  },
];

export function boardBackgroundCss(background: string | null | undefined): string {
  const light = BOARD_BACKGROUNDS.find((b) => b.id === "light")?.css || BOARD_BACKGROUNDS[0].css;
  if (!background) return light;
  if (background.startsWith("color:")) {
    const c = background.slice(6);
    return `linear-gradient(135deg, ${c} 0%, ${c}cc 100%)`;
  }
  const found = BOARD_BACKGROUNDS.find((b) => b.id === background);
  return found?.css || light;
}

/** Fundo claro do quadro — chrome do header usa texto escuro. */
export function isLightBoardBackground(background: string | null | undefined): boolean {
  return !background || background === "light";
}

export function isSchemaMissingError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string; status?: number };
  const msg = String(e.message || "");
  return (
    e.code === "PGRST205" ||
    e.code === "PGRST202" ||
    e.code === "42P01" ||
    e.code === "42883" ||
    e.status === 404 ||
    /schema cache|Could not find the (table|function)|(relation|function) .+ does not exist|404/i.test(msg)
  );
}

/** Evita spam de 404 no console quando o SQL ainda não foi aplicado. */
const missingTables = new Set<string>();

/** Tabelas do mesmo script kanban-card-detail.sql — se uma falta, as outras também. */
const CARD_DETAIL_TABLES = [
  "board_labels",
  "card_labels",
  "card_checklists",
  "card_checklist_items",
  "card_comments",
] as const;

export function markTableMissing(table: string) {
  missingTables.add(table);
}

export function isTableMissing(table: string) {
  return missingTables.has(table);
}

export function noteQueryError(table: string, error: unknown): boolean {
  if (!isSchemaMissingError(error)) return false;
  markTableMissing(table);
  if ((CARD_DETAIL_TABLES as readonly string[]).includes(table)) {
    for (const t of CARD_DETAIL_TABLES) markTableMissing(t);
  }
  return true;
}

export function isKanbanDetailSchemaMissing() {
  return (
    isTableMissing("card_labels") ||
    isTableMissing("board_labels") ||
    isTableMissing("card_checklists") ||
    isTableMissing("card_comments") ||
    isTableMissing("card_attachments")
  );
}

export function coverColor(coverUrl: string | null | undefined): string | null {
  if (!coverUrl) return null;
  if (coverUrl.startsWith("color:")) return coverUrl.slice(6);
  if (/^#[0-9a-fA-F]{6}$/.test(coverUrl)) return coverUrl;
  return null;
}

/** Texto legível sobre a cor da etiqueta (amarelo claro → preto). */
export function labelTextColor(hex: string | null | undefined): string {
  const raw = (hex || "").replace("#", "");
  if (raw.length !== 6) return "#fff";
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return "#fff";
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 160 ? "#1a1a1a" : "#fff";
}

export function initials(name: string | null | undefined, email?: string | null) {
  const base = (name || email || "?").trim();
  return base
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

/** Quadros só da importação (Trello / atividades). Ficam arquivados e fora da lista de quadros. */
export const QUADRO_TRELLO_IMPORTADO = "Marketing Coprel (Trello)";
export const QUADRO_TRELLO_POSTO_AMISA = "Posto Amisa (Trello)";
export const QUADRO_JEFERSON_ATIVIDADES = "Jeferson atividades 2026 (import)";

const QUADROS_TRELLO_IMPORTADOS = new Set([
  QUADRO_TRELLO_IMPORTADO,
  QUADRO_TRELLO_POSTO_AMISA,
  QUADRO_JEFERSON_ATIVIDADES,
]);

export function ehQuadroTrelloImportado(nome: string | null | undefined): boolean {
  return QUADROS_TRELLO_IMPORTADOS.has((nome || "").trim());
}

/** Lê `Categoria:` da descrição do card (import Trello / Jeferson). */
export function categoriaDaDescricaoCard(
  descricao: string | null | undefined,
): string | null {
  const plain = (descricao || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&");
  return plain.match(/Categoria:\s*([^\n]+)/)?.[1]?.trim() || null;
}

/** Etiqueta na retrospectiva: a categoria da planilha, ou Demanda. */
export function categoriaDoCardTrello(descricao: string | null | undefined): string {
  return categoriaDaDescricaoCard(descricao) || "Demanda";
}

/** Preferência: Categoria: na descrição → quadro importado → nome do quadro. */
export function categoriaDoCardKanban(
  boardNome: string | null | undefined,
  descricao: string | null | undefined,
): string | null {
  const fromDesc = categoriaDaDescricaoCard(descricao);
  if (fromDesc) return fromDesc;
  if (ehQuadroTrelloImportado(boardNome)) return "Demanda";
  return (boardNome || "").trim() || null;
}

/** Nome de lista do Kanban que indica cartão concluído (mesma regra do RPC de demandas). */
export function listaKanbanEhConcluida(nome: string | null | undefined): boolean {
  const n = (nome || "").toLowerCase();
  return /(conclu|feito|done|publicado|saiu)/.test(n);
}

/**
 * Prazo atrasado no Kanban: compara dia civil em Brasília (não instante UTC)
 * e ignora cartões concluídos / em lista de concluído.
 */
export function cardPrazoAtrasado(opts: {
  dueAt: string | null | undefined;
  completedAt?: string | null | undefined;
  listName?: string | null | undefined;
  now?: Date;
}): boolean {
  if (!opts.dueAt || opts.completedAt) return false;
  if (listaKanbanEhConcluida(opts.listName)) return false;
  const dueKey = civilDateKeyInMarketingTz(opts.dueAt);
  const todayKey = civilDateKeyInMarketingTz(opts.now ?? new Date());
  if (!dueKey || !todayKey) return false;
  return dueKey < todayKey;
}

/** Prazo cai no dia civil de hoje (Brasília), cartão ainda aberto. */
export function cardPrazoHoje(opts: {
  dueAt: string | null | undefined;
  completedAt?: string | null | undefined;
  listName?: string | null | undefined;
  now?: Date;
}): boolean {
  if (!opts.dueAt || opts.completedAt) return false;
  if (listaKanbanEhConcluida(opts.listName)) return false;
  const dueKey = civilDateKeyInMarketingTz(opts.dueAt);
  const todayKey = civilDateKeyInMarketingTz(opts.now ?? new Date());
  if (!dueKey || !todayKey) return false;
  return dueKey === todayKey;
}

/**
 * Patch de completed_at ao mover de/para lista concluída.
 * Retorna o patch a mesclar no update do card (ou {}).
 */
export function completedAtPatchForListMove(opts: {
  listName: string | null | undefined;
  currentCompletedAt: string | null | undefined;
  now?: string;
}): { completed_at?: string | null; start_at?: string } {
  const now = opts.now || new Date().toISOString();
  const done = listaKanbanEhConcluida(opts.listName);
  if (done && !opts.currentCompletedAt) {
    return { completed_at: now };
  }
  if (!done && opts.currentCompletedAt) {
    return { completed_at: null };
  }
  return {};
}
