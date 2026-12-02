import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Collision,
  type CollisionDetection,
  type DragCancelEvent,
  type DragOverEvent,
  type DropAnimation,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { Loader2, Plus, User } from "lucide-react";
import { toast } from "sonner";
import { EmpresaLogo } from "@/components/EmpresaLogo";
import { useAuth } from "@/contexts/AuthContext";
import { useEmpresa } from "@/contexts/EmpresaContext";
import type { Tables } from "@/integrations/supabase/types";
import { midPosition } from "@/lib/kanban";
import { canScopeEmpresa } from "@/lib/empresas";
import {
  boardBackgroundCss,
  completedAtPatchForListMove,
  deriveListColumnColor,
  isLightBoardBackground,
  listaKanbanEhConcluida,
  type BoardLabel,
  type CardMemberRow,
  type TeamMemberOption,
} from "@/lib/kanban-card";
import { cardMatchesBoardFilters } from "@/lib/board-card-match";
import {
  applyBoardUrlFilters,
  boardFiltersActive,
  boardUrlHasFilterParams,
  EMPTY_BOARD_URL_FILTERS,
  parseBoardUrlFilters,
  type BoardUrlFilters,
} from "@/lib/board-url-filters";
import { isEtapaLabel } from "@/lib/kanban-etiquetas";
import {
  adicionarMembroAoCard,
  arquivarCardsDaLista,
  arquivarLista,
  atualizarCapaBoard,
  atualizarListaCor,
  atualizarPosicaoCard,
  buscarBoardBundle,
  buscarCardPorId,
  buscarUltimaPosicaoNaLista,
  carregarBoardViewPrefs,
  contarCardsArquivados,
  criarCard,
  criarLista,
  definirEmpresasDoCard,
  emptyCardMeta,
  fetchTeamBoards,
  inserirEmpresaDoCard,
  persistirCard,
  prefetchKanbanEditors,
  removerMembroDoCard,
  renomearLista,
  reordenarListas,
  salvarBoardViewPrefs,
  sincronizarDemandaDoCard,
  type CardMeta,
} from "@/services/kanbanService";
import { CardDetailDialog } from "@/components/kanban/CardDetailDialog";
import { ArchivedCardsSheet } from "@/components/kanban/ArchivedCardsSheet";
import { BuscarCardsDialog } from "@/components/kanban/BuscarCardsDialog";
import { CardView } from "@/components/kanban/CardView";
import { ListColumn, type DisplayList } from "@/components/kanban/ListColumn";
import { BoardToolbar } from "@/components/kanban/BoardToolbar";
import { BoardShortcutsHelp } from "@/components/kanban/BoardShortcutsHelp";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { QUADROS_ESCOLHER_PATH } from "@/lib/team-prefs";
import { cn } from "@/lib/utils";
import {
  isListColSortId,
  isListDropId,
  listColSortId,
  markKanbanDragEnded,
  parseListColSortId,
  parseListDropId,
} from "@/lib/board-dnd";
import {
  EMPTY_BOARD_CHROME,
  lerBoardChromeLocal,
  salvarBoardChromeLocal,
  type BoardChromePrefs,
} from "@/lib/board-chrome-prefs";
import {
  EMPTY_BOARD_VIEW,
  effectiveListId,
  isPersonalListId,
  lerBoardViewLocal,
  newPersonalListId,
  normalizarBoardView,
  posicaoNaLista,
  salvarBoardViewLocal,
  type BoardViewPrefs,
} from "@/lib/board-view-prefs";
import {
  defaultBoardFilterPrefs,
  lerBoardFilterPrefs,
  salvarBoardFilterPrefs,
} from "@/lib/board-filter-prefs";
import { confirmar } from "@/components/shell/confirmar";

type Board = Tables<"boards">;
type BoardList = Tables<"board_lists">;
type Card = Tables<"cards">;

/** Referência estável: `|| []` inline criava um array novo a cada render e
 *  furava o memo do ListColumn em toda coluna vazia. */
const NO_CARDS: Card[] = [];

const CARD_DROP_ANIMATION: DropAnimation = {
  duration: 240,
  easing: "cubic-bezier(.2,.8,.2,1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0" } },
  }),
};

type ActiveDragCard = {
  card: Card;
  listName: string;
  meta?: CardMeta;
  fromDemanda?: boolean;
};

/**
 * Cartão mais próximo do PONTEIRO no eixo Y, usando os rects que o dnd-kit já
 * mediu (sem ler o DOM). Serve para quando o ponteiro está dentro da coluna mas
 * não sobre um cartão — padding lateral, espaçador de fim.
 */
function nearestCardByPointerY(
  args: Parameters<CollisionDetection>[0],
  cardIds: string[],
): Collision | null {
  const { pointerCoordinates, droppableRects, droppableContainers } = args;
  if (!pointerCoordinates || cardIds.length === 0) return null;
  let best: Collision | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const id of cardIds) {
    const rect = droppableRects.get(id);
    if (!rect) continue;
    const container = droppableContainers.find((c) => String(c.id) === id);
    if (!container) continue;
    const dist = Math.abs(pointerCoordinates.y - (rect.top + rect.height / 2));
    if (dist < bestDist) {
      bestDist = dist;
      best = { id, data: { droppableContainer: container, value: dist } };
    }
  }
  return best;
}

export default function BoardKanban() {
  const { boardId } = useParams<{ boardId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { empresas, empresaAtiva } = useEmpresa();
  const queryClient = useQueryClient();

  // Cache por quadro: voltar para um quadro visitado há pouco mostra o
  // conteúdo na hora (sem spinner) em vez de recarregar tudo de novo — só
  // refaz a busca em segundo plano quando os dados ficam "velhos" (60s).
  const boardQuery = useQuery({
    queryKey: ["board-bundle", boardId],
    queryFn: () => buscarBoardBundle(boardId as string),
    enabled: !!boardId && !!user,
  });

  useEffect(() => {
    prefetchKanbanEditors();
  }, []);

  const archivedCountQuery = useQuery({
    queryKey: ["board-archived-count", boardId],
    queryFn: () => contarCardsArquivados(boardId as string),
    enabled: !!boardId && !!user,
  });

  const [board, setBoard] = useState<Board | null>(null);
  const [teamNome, setTeamNome] = useState<string>("");
  const [lists, setLists] = useState<BoardList[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [activeDrag, setActiveDrag] = useState<ActiveDragCard | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [saving, setSaving] = useState(false);
  const [boardLabels, setBoardLabels] = useState<BoardLabel[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([]);
  const [boardTeamMembers, setBoardTeamMembers] = useState<TeamMemberOption[]>([]);
  const [metaByCard, setMetaByCard] = useState<Record<string, CardMeta>>({});
  const [demandaCardIds, setDemandaCardIds] = useState<Set<string>>(new Set());
  /** Já abrimos este ?card= nesta montagem (evita setState repetido). */
  const deepLinkedCardRef = useRef<string | null>(null);
  /** Filtro multi-empresa: null = todas; senão Set de ids + flag semEmpresa. */
  const [filtroEmpresas, setFiltroEmpresas] = useState<Set<string> | null>(null);
  const [filtroSemEmpresa, setFiltroSemEmpresa] = useState(false);
  const boardFiltersHydratedRef = useRef(false);
  const [urlFilters, setUrlFilters] = useState<BoardUrlFilters>(EMPTY_BOARD_URL_FILTERS);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [buscarCardsOpen, setBuscarCardsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [composeTargetListId, setComposeTargetListId] = useState<string | null>(null);
  const [composeRequestId, setComposeRequestId] = useState(0);
  const [liveMessage, setLiveMessage] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const qUrlDebounceRef = useRef<number | null>(null);
  const pendingUrlFiltersRef = useRef<BoardUrlFilters | null>(null);
  const [dismissLocked, setDismissLocked] = useState(false);
  const dismissUnlockTimer = useRef<number | null>(null);
  const [viewPrefs, setViewPrefs] = useState<BoardViewPrefs>(EMPTY_BOARD_VIEW);
  const viewPrefsRef = useRef<BoardViewPrefs>(EMPTY_BOARD_VIEW);
  const [chromePrefs, setChromePrefs] = useState<BoardChromePrefs>(EMPTY_BOARD_CHROME);
  const chromePrefsRef = useRef<BoardChromePrefs>(EMPTY_BOARD_CHROME);
  const [teamBoards, setTeamBoards] = useState<{ id: string; nome: string }[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const dragOriginRef = useRef<{ cardId: string; listId: string; posicao: number } | null>(
    null,
  );
  const dragSnapshotRef = useRef<{ prefs: BoardViewPrefs; cards: Card[] } | null>(null);
  /** Cópia viva dos cards durante o arrasto — imune a closure velho entre dragovers. */
  const dragCardsRef = useRef<Card[]>([]);
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const cardsByListRef = useRef<Map<string, Card[]>>(new Map());

  const commitViewPrefs = useCallback(
    (next: BoardViewPrefs, persist: boolean) => {
      viewPrefsRef.current = next;
      setViewPrefs(next);
      if (!persist || !user || !boardId) return;
      salvarBoardViewLocal(user.id, boardId, next);
      void salvarBoardViewPrefs({
        boardId,
        profileId: user.id,
        personalLists: next.personalLists,
        placements: next.placements,
      });
    },
    [user, boardId],
  );

  const commitChromePrefs = useCallback(
    (next: BoardChromePrefs) => {
      chromePrefsRef.current = next;
      setChromePrefs(next);
      if (!user || !boardId) return;
      salvarBoardChromeLocal(user.id, boardId, next);
    },
    [user, boardId],
  );

  useEffect(() => {
    if (!user || !boardId) return;
    const local = lerBoardViewLocal(user.id, boardId);
    viewPrefsRef.current = local;
    setViewPrefs(local);
    const chrome = lerBoardChromeLocal(user.id, boardId);
    chromePrefsRef.current = chrome;
    setChromePrefs(chrome);
    let cancelled = false;
    void (async () => {
      const { data } = await carregarBoardViewPrefs(boardId, user.id);
      if (cancelled) return;
      if (!data) return;
      const next = normalizarBoardView({
        personal_lists: data.personal_lists,
        placements: data.placements,
      });
      viewPrefsRef.current = next;
      setViewPrefs(next);
      salvarBoardViewLocal(user.id, boardId, next);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, boardId]);

  useEffect(() => {
    const id = "kanban-trello-compact-styles";
    if (document.getElementById(id)) return;
    const style = document.createElement("style");
    style.id = id;
    style.textContent =
      ".kanban-cards-scroll{scrollbar-width:thin}body.dragging{cursor:grabbing!important;user-select:none!important}";
    document.head.appendChild(style);
  }, []);

  /** Ao trocar de quadro, permite nova hidratação (prefs por board). */
  useEffect(() => {
    boardFiltersHydratedRef.current = false;
  }, [boardId]);

  const flushUrlFilters = useCallback(
    (next: BoardUrlFilters) => {
      pendingUrlFiltersRef.current = null;
      setSearchParams((prev) => applyBoardUrlFilters(prev, next), { replace: true });
    },
    [setSearchParams],
  );

  /** Hidrata filtros da URL (+ fallback localStorage por quadro). */
  useEffect(() => {
    if (!user || !boardId) return;
    const saved = lerBoardFilterPrefs(user.id, boardId);
    const fallback = saved ?? defaultBoardFilterPrefs();
    const parsed = parseBoardUrlFilters(searchParams, fallback);
    setUrlFilters(parsed);

    const firstHydrate = !boardFiltersHydratedRef.current;
    if (firstHydrate) {
      setFiltroEmpresas(null);
      setFiltroSemEmpresa(false);
      boardFiltersHydratedRef.current = true;
      // URL sem params de filtro mas prefs salvas → espelha na URL uma vez.
      if (!boardUrlHasFilterParams(searchParams) && boardFiltersActive(parsed)) {
        flushUrlFilters(parsed);
      }
    }
  }, [user, boardId, searchParams, flushUrlFilters]);

  const commitUrlFilters = useCallback(
    (next: BoardUrlFilters) => {
      setUrlFilters(next);
      if (user && boardId) salvarBoardFilterPrefs(user.id, boardId, next);

      if (qUrlDebounceRef.current) {
        window.clearTimeout(qUrlDebounceRef.current);
        qUrlDebounceRef.current = null;
      }

      const currentQ = (searchParams.get("q") || "").trim();
      const nextQ = (next.q || "").trim();
      // Digitar em q não reescreve a URL a cada tecla (evita travar o quadro).
      if (nextQ !== currentQ) {
        pendingUrlFiltersRef.current = next;
        qUrlDebounceRef.current = window.setTimeout(() => {
          qUrlDebounceRef.current = null;
          const latest = pendingUrlFiltersRef.current;
          if (latest) flushUrlFilters(latest);
        }, 200);
        return;
      }
      flushUrlFilters(next);
    },
    [user, boardId, searchParams, flushUrlFilters],
  );

  const clearUrlFilters = useCallback(() => {
    const next = { ...EMPTY_BOARD_URL_FILTERS, apenasMinhas: false };
    setUrlFilters(next);
    if (user && boardId) salvarBoardFilterPrefs(user.id, boardId, next);
    if (qUrlDebounceRef.current) {
      window.clearTimeout(qUrlDebounceRef.current);
      qUrlDebounceRef.current = null;
    }
    flushUrlFilters(next);
  }, [user, boardId, flushUrlFilters]);

  useEffect(
    () => () => {
      if (qUrlDebounceRef.current) window.clearTimeout(qUrlDebounceRef.current);
    },
    [],
  );

  const lockDialogDismiss = useCallback(() => {
    setDismissLocked(true);
    if (dismissUnlockTimer.current) window.clearTimeout(dismissUnlockTimer.current);
    dismissUnlockTimer.current = window.setTimeout(() => {
      setDismissLocked(false);
      dismissUnlockTimer.current = null;
    }, 500);
  }, []);

  const clearCardQuery = useCallback(() => {
    if (!searchParams.get("card")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("card");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  /** Abre o cartão e grava ?card= para link compartilhável / refresh. */
  const openEditingCard = useCallback(
    (card: Card) => {
      setEditingCard(card);
      const current = searchParams.get("card");
      if (current === card.id) return;
      const next = new URLSearchParams(searchParams);
      next.set("card", card.id);
      setSearchParams(next, { replace: true });
      deepLinkedCardRef.current = card.id;
    },
    [searchParams, setSearchParams],
  );

  const closeEditingCard = useCallback(() => {
    if (dismissLocked) return;
    setEditingCard(null);
    clearCardQuery();
  }, [dismissLocked, clearCardQuery]);

  useEffect(() => {
    return () => {
      if (dismissUnlockTimer.current) window.clearTimeout(dismissUnlockTimer.current);
    };
  }, []);

  const invalidateArchived = useCallback(() => {
    if (!boardId) return;
    void queryClient.invalidateQueries({ queryKey: ["board-archived", boardId] });
    void queryClient.invalidateQueries({ queryKey: ["board-archived-count", boardId] });
  }, [boardId, queryClient]);

  const upsertActiveCard = useCallback((updated: Card) => {
    setCards((prev) => {
      if (updated.archived) return prev.filter((c) => c.id !== updated.id);
      const i = prev.findIndex((c) => c.id === updated.id);
      if (i === -1) return [...prev, updated];
      const next = [...prev];
      next[i] = updated;
      return next;
    });
  }, []);

  // Sincroniza o estado local (que o drag-and-drop e as ações mutam de forma
  // otimista) sempre que a query resolve — no mount e nas revalidações.
  useEffect(() => {
    if (!boardQuery.data) return;
    const bundle = boardQuery.data;
    setBoard(bundle.board);
    setTeamNome(bundle.teamNome);
    setLists(bundle.lists);
    setCards(bundle.cards);
    setBoardLabels(bundle.boardLabels);
    setTeamMembers(bundle.teamMembers);
    setBoardTeamMembers(bundle.boardTeamMembers || []);
    setMetaByCard(bundle.metaByCard);
    setDemandaCardIds(new Set(bundle.demandaCardIds || []));
  }, [boardQuery.data]);

  useEffect(() => {
    const teamId = board?.team_id;
    if (!teamId) {
      setTeamBoards([]);
      return;
    }
    let cancelled = false;
    void fetchTeamBoards(teamId).then((rows) => {
      if (cancelled) return;
      setTeamBoards(rows.map((b) => ({ id: b.id, nome: b.nome })));
    });
    return () => {
      cancelled = true;
    };
  }, [board?.team_id]);

  // Só mostra o spinner de página inteira quando ainda não há nada em cache.
  const loading = boardQuery.isLoading;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleMembersMetaChanged = useCallback((cardId: string, members: CardMemberRow[]) => {
    setMetaByCard((prev) => ({
      ...prev,
      [cardId]: {
        ...(prev[cardId] || emptyCardMeta()),
        members,
      },
    }));
  }, []);

  const handleEmpresasMetaChanged = useCallback((cardId: string, empresaIds: string[]) => {
    setMetaByCard((prev) => ({
      ...prev,
      [cardId]: {
        ...(prev[cardId] || emptyCardMeta()),
        empresaIds,
      },
    }));
  }, []);

  const handleLabelsMetaChanged = useCallback((cardId: string, labelIds: string[]) => {
    setMetaByCard((prev) => ({
      ...prev,
      [cardId]: {
        ...(prev[cardId] || emptyCardMeta()),
        labelIds,
      },
    }));
  }, []);

  // Deep link: /quadros/board/:id?card=:cardId — inclusive arquivado.
  // Não apaga o ?card= ao abrir: isso remonta/fecha o diálogo na hora.
  useEffect(() => {
    const cardId = searchParams.get("card");
    if (!cardId) {
      deepLinkedCardRef.current = null;
      return;
    }
    if (loading || !boardId) return;
    if (deepLinkedCardRef.current === cardId) return;

    const openFromLink = (card: Card) => {
      deepLinkedCardRef.current = cardId;
      lockDialogDismiss();
      setEditingCard(card);
    };

    const found = cards.find((c) => c.id === cardId);
    if (found) {
      openFromLink(found);
      return;
    }
    let cancelled = false;
    void (async () => {
      const onBoard = await buscarCardPorId(cardId, boardId);
      if (cancelled) return;
      if (onBoard.data) {
        openFromLink(onBoard.data);
        return;
      }
      // Card pode ter sido movido de quadro — busca só por id e redireciona.
      const anyBoard = await buscarCardPorId(cardId);
      if (cancelled) return;
      const row = anyBoard.data as (Card & { board_id?: string }) | null;
      if (row?.board_id && row.board_id !== boardId) {
        navigate(`/quadros/board/${row.board_id}?card=${cardId}`, { replace: true });
        return;
      }
      if (row) {
        openFromLink(row);
        return;
      }
      toast.error("Card não encontrado", {
        description: "A notificação aponta para um cartão que não existe mais.",
      });
      deepLinkedCardRef.current = cardId;
      const next = new URLSearchParams(searchParams);
      next.delete("card");
      setSearchParams(next, { replace: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, loading, cards, boardId, lockDialogDismiss, navigate, setSearchParams]);

  const visibleCards = useMemo(() => {
    // Empresa: oculta aqui. Filtros da URL (Só minhas, busca, etc.) ocultam em cardsByList.
    let list = cards;
    const filtroAtivo = filtroEmpresas !== null || filtroSemEmpresa;
    if (filtroAtivo) {
      const ids = filtroEmpresas || new Set<string>();
      list = list.filter((c) => {
        const cardEmpresas =
          metaByCard[c.id]?.empresaIds?.length
            ? metaByCard[c.id].empresaIds
            : c.empresa_id
              ? [c.empresa_id]
              : [];
        if (!cardEmpresas.length) return filtroSemEmpresa;
        return cardEmpresas.some((id) => ids.has(id));
      });
    }
    return list;
  }, [cards, filtroEmpresas, filtroSemEmpresa, metaByCard]);

  const filtersActive = boardFiltersActive(urlFilters);
  const matchingCardIds = useMemo(() => {
    const listNameById = new Map(lists.map((l) => [l.id, l.nome]));
    const set = new Set<string>();
    for (const c of visibleCards) {
      const listId = effectiveListId(c.id, c.list_id, viewPrefs);
      if (
        cardMatchesBoardFilters(
          c,
          metaByCard[c.id],
          boardLabels.filter((l) => !isEtapaLabel(l.nome, lists.map((x) => x.nome))),
          urlFilters,
          user?.id,
          listNameById.get(listId) ?? null,
        )
      ) {
        set.add(c.id);
      }
    }
    return set;
  }, [visibleCards, metaByCard, boardLabels, lists, urlFilters, user?.id, viewPrefs]);

  const filterLabels = useMemo(
    () => boardLabels.filter((l) => !isEtapaLabel(l.nome, lists.map((x) => x.nome))),
    [boardLabels, lists],
  );

  const filtroEmpresaAtivo = filtroEmpresas !== null || filtroSemEmpresa;

  const displayLists = useMemo<DisplayList[]>(() => {
    const team = lists.map((l) => ({
      id: l.id,
      nome: l.nome,
      posicao: l.posicao,
      personal: false as const,
      cor: l.cor ?? chromePrefs.listColors[l.id] ?? deriveListColumnColor(l.id),
    }));
    const personal = viewPrefs.personalLists.map((l) => ({
      id: l.id,
      nome: l.nome,
      posicao: l.posicao,
      personal: true as const,
      cor: l.cor ?? chromePrefs.listColors[l.id] ?? deriveListColumnColor(l.id),
    }));
    return [...team, ...personal].sort((a, b) => a.posicao - b.posicao);
  }, [lists, viewPrefs.personalLists, chromePrefs.listColors]);

  const officialListNames = useMemo(() => lists.map((l) => l.nome), [lists]);

  const cardsByList = useMemo(() => {
    const map = new Map<string, Card[]>();
    for (const list of displayLists) map.set(list.id, []);
    for (const card of visibleCards) {
      if (filtersActive && !matchingCardIds.has(card.id)) continue;
      const listId = effectiveListId(card.id, card.list_id, viewPrefs);
      const arr = map.get(listId) || [];
      arr.push(card);
      map.set(listId, arr);
    }
    for (const [id, arr] of map) {
      map.set(
        id,
        [...arr].sort(
          (a, b) =>
            posicaoNaLista(a.id, a.posicao, id, viewPrefs) -
            posicaoNaLista(b.id, b.posicao, id, viewPrefs),
        ),
      );
    }
    return map;
  }, [displayLists, visibleCards, viewPrefs, filtersActive, matchingCardIds]);

  cardsByListRef.current = cardsByList;

  /**
   * Uma métrica só — o ponteiro — do começo ao fim. Antes a coluna era escolhida
   * por pointerWithin e o cartão dentro dela por closestCenter (centro do
   * retângulo arrastado): dois sistemas de coordenadas diferentes, e o slot saía
   * 1–2 posições fora de onde o cursor estava.
   */
  const boardCollisionDetection: CollisionDetection = useCallback((args) => {
    // Arrastando COLUNA: só colide com colunas.
    if (args.active.data.current?.type === "list") {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) =>
          isListColSortId(String(c.id)),
        ),
      });
    }

    const cardContainers = args.droppableContainers.filter(
      (c) => !isListDropId(String(c.id)) && !isListColSortId(String(c.id)),
    );
    const listContainers = args.droppableContainers.filter((c) =>
      isListDropId(String(c.id)),
    );

    // Teclado: não há ponteiro, pointerWithin devolveria vazio.
    if (!args.pointerCoordinates) {
      return closestCenter({
        ...args,
        droppableContainers: [...cardContainers, ...listContainers],
      });
    }

    // 1) Cartão sob o ponteiro ganha sempre.
    const onCard = pointerWithin({ ...args, droppableContainers: cardContainers });
    if (onCard.length > 0) {
      lastOverId.current = onCard[0].id;
      return onCard;
    }

    // 2) Dentro da coluna, mas não sobre um cartão (padding lateral, espaçador).
    const onList = pointerWithin({ ...args, droppableContainers: listContainers });
    if (onList.length > 0) {
      const listId = parseListDropId(String(onList[0].id));
      const cardIds = listId
        ? (cardsByListRef.current.get(listId) || []).map((c) => c.id)
        : [];
      const nearest = nearestCardByPointerY(args, cardIds);
      if (nearest) {
        lastOverId.current = nearest.id;
        return [nearest];
      }
      lastOverId.current = onList[0].id;
      return onList;
    }

    // 3) Fora de tudo (autoscroll horizontal): segura o último alvo válido.
    const fallback = rectIntersection(args);
    if (fallback.length > 0) {
      lastOverId.current = fallback[0].id;
      return fallback;
    }
    const keep = lastOverId.current
      ? args.droppableContainers.find((c) => c.id === lastOverId.current)
      : undefined;
    return keep
      ? [{ id: keep.id, data: { droppableContainer: keep, value: 0 } }]
      : [];
  }, []);

  const findContainer = (id: string): string | null => {
    const prefs = viewPrefsRef.current;
    const dropListId = parseListDropId(id);
    if (dropListId) {
      if (lists.some((l) => l.id === dropListId)) return dropListId;
      if (prefs.personalLists.some((l) => l.id === dropListId)) return dropListId;
      return null;
    }
    const colListId = parseListColSortId(id);
    if (colListId) {
      if (lists.some((l) => l.id === colListId)) return colListId;
      if (prefs.personalLists.some((l) => l.id === colListId)) return colListId;
      return null;
    }
    if (lists.some((l) => l.id === id)) return id;
    if (prefs.personalLists.some((l) => l.id === id)) return id;
    const card = cards.find((c) => c.id === id);
    if (!card) return null;
    return effectiveListId(card.id, card.list_id, prefs);
  };

  const onDragStart = (event: DragStartEvent) => {
    document.body.classList.add("dragging");
    const t = event.active.data.current?.type;
    if (t === "list") {
      setActiveDrag(null);
      return;
    }
    const card = cards.find((c) => c.id === event.active.id);
    if (card) {
      const listId = effectiveListId(card.id, card.list_id, viewPrefsRef.current);
      const listNome =
        displayLists.find((l) => l.id === listId)?.nome ||
        lists.find((l) => l.id === listId)?.nome ||
        "";
      setActiveDrag({
        card,
        listName: listNome,
        meta: metaByCard[card.id],
        fromDemanda: demandaCardIds.has(card.id),
      });
      dragOriginRef.current = { cardId: card.id, listId: card.list_id, posicao: card.posicao };
      dragCardsRef.current = cards;
      dragSnapshotRef.current = {
        prefs: structuredClone(viewPrefsRef.current),
        cards: cards.map((c) => ({ ...c })),
      };
    } else {
      setActiveDrag(null);
    }
  };

  const persistListOrder = async (ordered: DisplayList[]) => {
    const withPos = ordered.map((l, i) => ({ ...l, posicao: (i + 1) * 1000 }));
    const teamUpdates = withPos.filter((l) => !l.personal).map((l) => ({ id: l.id, posicao: l.posicao }));
    const personalUpdates = withPos.filter((l) => l.personal);

    if (teamUpdates.length) {
      setLists((prev) =>
        prev.map((l) => {
          const u = teamUpdates.find((x) => x.id === l.id);
          return u ? { ...l, posicao: u.posicao } : l;
        }),
      );
    }
    if (personalUpdates.length) {
      commitViewPrefs(
        {
          ...viewPrefsRef.current,
          personalLists: viewPrefsRef.current.personalLists.map((l) => {
            const u = personalUpdates.find((x) => x.id === l.id);
            return u ? { ...l, posicao: u.posicao } : l;
          }),
        },
        true,
      );
    }
    if (teamUpdates.length) {
      const { error } = await reordenarListas(teamUpdates);
      if (error) {
        toast.error(
          /cor|column|schema|PGRST/i.test(error.message || "")
            ? error.message
            : "Não foi possível salvar a ordem das etapas.",
        );
        void boardQuery.refetch();
      }
    }
  };

  /**
   * Índice de inserção em `siblings` (que NÃO contém o cartão ativo).
   * Sobre um cartão: acima ou abaixo dele conforme o topo do retângulo arrastado
   * já passou do meio do alvo — receita do dnd-kit multi-container. Sem o `+1` o
   * cartão só entrava ACIMA do alvo, e não havia como soltar no fim da coluna.
   * Sobre a coluna / o espaçador de fim: anexa no fim.
   */
  const resolveInsertAt = (
    siblings: Card[],
    overId: string,
    activeTop: number | null,
    overRect: { top: number; height: number } | null,
  ): number => {
    const overIndex = siblings.findIndex((c) => c.id === overId);
    if (overIndex < 0) return siblings.length;
    if (activeTop == null || !overRect) return overIndex;
    const isBelow = activeTop > overRect.top + overRect.height / 2;
    return isBelow ? overIndex + 1 : overIndex;
  };

  const restoreDragSnapshot = () => {
    if (dragSnapshotRef.current) {
      commitViewPrefs(dragSnapshotRef.current.prefs, false);
      setCards(dragSnapshotRef.current.cards);
    }
    dragOriginRef.current = null;
    dragSnapshotRef.current = null;
    dragCardsRef.current = [];
  };

  const onDragCancel = (_event: DragCancelEvent) => {
    markKanbanDragEnded();
    document.body.classList.remove("dragging");
    lastOverId.current = null;
    setActiveDrag(null);
    restoreDragSnapshot();
  };

  const onDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    if (active.data.current?.type === "list") return;

    const activeId = String(active.id);
    const overId = String(over.id);
    const overList = findContainer(overId);
    if (!overList) return;
    if (chromePrefsRef.current.collapsedListIds.includes(overList)) return;

    const prefs = viewPrefsRef.current;
    // Lê do ref, não do closure: dois dragovers no mesmo frame veriam o mesmo
    // `cards` velho e o cartão ficaria indo e voltando.
    const liveCards = dragCardsRef.current.length ? dragCardsRef.current : cards;
    const moving = liveCards.find((c) => c.id === activeId);
    if (!moving) return;
    const currentList = effectiveListId(moving.id, moving.list_id, prefs);

    // MESMA coluna: não toca no estado. O verticalListSortingStrategy já faz o
    // preview transladando os vizinhos. Reordenar o array aqui briga com ele —
    // cada card se move duas vezes (reorder no DOM + transform da strategy),
    // passa do ponto, os rects mudam, a colisão muda e isso realimenta: é o
    // pulo descontrolado dos cards de baixo. A ordem final sai do onDragEnd.
    // Bônus: segurar um card na mesma coluna deixa de causar render nenhum.
    if (currentList === overList) return;

    // Troca de COLUNA: aqui o reorder otimista é necessário, porque nenhum
    // SortableContext mostra um card que ainda pertence à lista de origem.
    const siblings = liveCards
      .filter((c) => c.id !== activeId && effectiveListId(c.id, c.list_id, prefs) === overList)
      .sort(
        (a, b) =>
          posicaoNaLista(a.id, a.posicao, overList, prefs) -
          posicaoNaLista(b.id, b.posicao, overList, prefs),
      );

    const activeTop = active.rect.current.translated?.top ?? null;
    const insertAt = resolveInsertAt(siblings, overId, activeTop, over.rect ?? null);

    const beforeCard = siblings[insertAt - 1];
    const afterCard = siblings[insertAt];
    const before = beforeCard
      ? posicaoNaLista(beforeCard.id, beforeCard.posicao, overList, prefs)
      : null;
    const after = afterCard
      ? posicaoNaLista(afterCard.id, afterCard.posicao, overList, prefs)
      : null;
    const posicao = midPosition(before, after);

    if (isPersonalListId(overList, prefs)) {
      const existing = prefs.placements[activeId];
      if (existing?.listId === overList && existing.posicao === posicao) return;
      commitViewPrefs(
        {
          ...prefs,
          placements: {
            ...prefs.placements,
            [activeId]: { listId: overList, posicao },
          },
        },
        false,
      );
      return;
    }

    if (prefs.placements[activeId]) {
      const nextPrefs: BoardViewPrefs = {
        ...prefs,
        placements: { ...prefs.placements },
      };
      delete nextPrefs.placements[activeId];
      commitViewPrefs(nextPrefs, false);
    }

    if (moving.list_id === overList && moving.posicao === posicao) return;

    // Sem startTransition: como baixa prioridade o React atrasava/interrompia a
    // reordenação otimista enquanto a medição do dnd-kit rodava na hora.
    const next = liveCards.map((c) =>
      c.id === activeId ? { ...c, list_id: overList, posicao } : c,
    );
    dragCardsRef.current = next;
    setCards(next);
  };

  const onDragEnd = async (event: DragEndEvent) => {
    markKanbanDragEnded();
    document.body.classList.remove("dragging");
    lastOverId.current = null;
    setActiveDrag(null);
    const { active, over } = event;

    if (active.data.current?.type === "list") {
      if (!over) return;
      const activeId = parseListColSortId(String(active.id)) || String(active.id);
      const overId = String(over.id);
      const overListId =
        over.data.current?.type === "list"
          ? String(
              over.data.current.listId ||
                parseListColSortId(overId) ||
                parseListDropId(overId) ||
                overId,
            )
          : findContainer(overId);
      if (!overListId || activeId === overListId) return;
      const oldIndex = displayLists.findIndex((l) => l.id === activeId);
      const newIndex = displayLists.findIndex((l) => l.id === overListId);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
      const next = arrayMove(displayLists, oldIndex, newIndex);
      void persistListOrder(next);
      return;
    }

    if (!over) {
      restoreDragSnapshot();
      return;
    }
    const activeId = String(active.id);
    const overId = String(over.id);
    const listId = findContainer(overId) || findContainer(activeId);
    if (!listId) {
      restoreDragSnapshot();
      return;
    }

    const prefs = viewPrefsRef.current;
    const destPersonal = isPersonalListId(listId, prefs);
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;
    dragSnapshotRef.current = null;

    // Mesma entrada e mesmo critério do onDragOver: assim o destino final não
    // divirja do preview que estava na tela.
    const liveCards = dragCardsRef.current.length ? dragCardsRef.current : cards;
    const siblings = liveCards
      .filter((c) => c.id !== activeId && effectiveListId(c.id, c.list_id, prefs) === listId)
      .sort(
        (a, b) =>
          posicaoNaLista(a.id, a.posicao, listId, prefs) -
          posicaoNaLista(b.id, b.posicao, listId, prefs),
      );

    const activeTop = active.rect.current.translated?.top ?? null;
    const insertAt = resolveInsertAt(siblings, overId, activeTop, over.rect ?? null);

    const beforeCard = siblings[insertAt - 1];
    const afterCard = siblings[insertAt];
    const before = beforeCard
      ? posicaoNaLista(beforeCard.id, beforeCard.posicao, listId, prefs)
      : null;
    const after = afterCard
      ? posicaoNaLista(afterCard.id, afterCard.posicao, listId, prefs)
      : null;
    const posicao = midPosition(before, after);

    const moving = liveCards.find((c) => c.id === activeId);
    if (!moving) {
      dragCardsRef.current = [];
      return;
    }

    if (destPersonal) {
      dragCardsRef.current = [];
      if (origin) {
        setCards(
          liveCards.map((c) =>
            c.id === activeId
              ? { ...c, list_id: origin.listId, posicao: origin.posicao }
              : c,
          ),
        );
      }
      commitViewPrefs(
        {
          ...prefs,
          placements: {
            ...prefs.placements,
            [activeId]: { listId, posicao },
          },
        },
        true,
      );
      return;
    }

    const nextPrefs: BoardViewPrefs = {
      ...prefs,
      placements: { ...prefs.placements },
    };
    delete nextPrefs.placements[activeId];
    commitViewPrefs(nextPrefs, true);

    let nextCards = liveCards.map((c) =>
      c.id === activeId ? { ...c, list_id: listId, posicao } : c,
    );

    const targetList = lists.find((l) => l.id === listId);
    const donePatch = completedAtPatchForListMove({
      listName: targetList?.nome,
      currentCompletedAt: moving.completed_at,
    });
    if (donePatch.completed_at !== undefined) {
      nextCards = nextCards.map((c) =>
        c.id === activeId ? { ...c, ...donePatch } : c,
      );
    }
    dragCardsRef.current = [];
    setCards(nextCards);

    const { error } = await atualizarPosicaoCard(activeId, {
      list_id: listId,
      posicao,
      ...donePatch,
    });
    if (error) {
      toast.error(error.message);
      void boardQuery.refetch();
    } else {
      void sincronizarDemandaDoCard(activeId);
      if (moving.list_id !== listId && targetList) {
        toast.success(`Movido para ${targetList.nome}`);
        setLiveMessage(`Movido para ${targetList.nome}`);
      }
    }
  };

  const createCardInList = useCallback(
    async (listId: string, title: string): Promise<boolean> => {
      if (!user || !boardId || !title.trim()) return false;
      const prefs = viewPrefsRef.current;
      const personalDest = isPersonalListId(listId, prefs);
      const officialList = personalDest
        ? [...lists]
            .sort((a, b) => a.posicao - b.posicao)
            .find((l) => !listaKanbanEhConcluida(l.nome)) || lists[0]
        : lists.find((l) => l.id === listId);
      if (!officialList) {
        toast.error("Não há etapa oficial para criar o cartão.");
        return false;
      }
      setSaving(true);
      try {
        const { data: listTail } = await buscarUltimaPosicaoNaLista(officialList.id);
        const officialLast = listTail?.[0]?.posicao ?? null;
        const posicao = midPosition(officialLast, null);

        let personalPosicao = posicao;
        if (personalDest) {
          const parked = cards.filter(
            (c) => effectiveListId(c.id, c.list_id, prefs) === listId,
          );
          const lastParked = parked
            .sort(
              (a, b) =>
                posicaoNaLista(a.id, a.posicao, listId, prefs) -
                posicaoNaLista(b.id, b.posicao, listId, prefs),
            )
            .at(-1);
          personalPosicao = midPosition(
            lastParked ? posicaoNaLista(lastParked.id, lastParked.posicao, listId, prefs) : null,
            null,
          );
        }

        const empresaId = canScopeEmpresa(empresaAtiva?.id) ? empresaAtiva!.id : null;
        const { data, error } = await criarCard({
          boardId,
          listId: officialList.id,
          titulo: title.trim(),
          posicao,
          createdBy: user.id,
          empresaId,
          startAt: new Date().toISOString(),
        });
        if (error || !data) {
          toast.error(error?.message || "Erro ao criar cartão");
          return false;
        }
        if (empresaId) await inserirEmpresaDoCard(data.id, empresaId);
        setCards((prev) => [...prev, data]);
        setMetaByCard((prev) => ({
          ...prev,
          [data.id]: {
            ...emptyCardMeta(),
            empresaIds: empresaId ? [empresaId] : [],
            creator: {
              id: user.id,
              nome: profile?.nome ?? null,
              email: profile?.email ?? user.email ?? null,
              avatar_url: profile?.avatar_url ?? null,
            },
          },
        }));
        if (personalDest) {
          commitViewPrefs(
            {
              ...prefs,
              placements: {
                ...prefs.placements,
                [data.id]: { listId, posicao: personalPosicao },
              },
            },
            true,
          );
        }
        const { data: memberRow, error: memberErr, skipped } = await adicionarMembroAoCard(
          data.id,
          user.id,
        );
        if (!skipped && !memberErr && memberRow) {
          const me = teamMembers.find((t) => t.profile_id === user.id);
          const row: CardMemberRow = {
            ...memberRow,
            profile: me
              ? { id: me.profile_id, nome: me.nome, email: me.email, avatar_url: me.avatar_url }
              : null,
          };
          setMetaByCard((prev) => ({
            ...prev,
            [data.id]: {
              ...(prev[data.id] || emptyCardMeta()),
              members: [row],
            },
          }));
        }
        return true;
      } finally {
        setSaving(false);
      }
    },
    [
      user,
      boardId,
      lists,
      cards,
      empresaAtiva,
      profile?.nome,
      profile?.email,
      profile?.avatar_url,
      teamMembers,
      commitViewPrefs,
    ],
  );

  const setListColor = useCallback(
    async (listId: string, cor: string | null) => {
      if (isPersonalListId(listId, viewPrefsRef.current)) {
        commitViewPrefs(
          {
            ...viewPrefsRef.current,
            personalLists: viewPrefsRef.current.personalLists.map((l) =>
              l.id === listId ? { ...l, cor } : l,
            ),
          },
          true,
        );
        return;
      }
      const { data, error } = await atualizarListaCor(listId, cor);
      if (error) {
        toast.error(
          /column|schema|cor|PGRST/i.test(error.message || "")
            ? "Rode supabase/kanban-listas-cor.sql no SQL Editor do Supabase."
            : error.message,
        );
        return;
      }
      if (data) setLists((prev) => prev.map((l) => (l.id === listId ? data : l)));
      const nextColors = { ...chromePrefsRef.current.listColors };
      if (cor) nextColors[listId] = cor;
      else delete nextColors[listId];
      commitChromePrefs({ ...chromePrefsRef.current, listColors: nextColors });
    },
    [commitViewPrefs, commitChromePrefs],
  );

  const toggleCollapse = useCallback(
    (listId: string) => {
      const cur = chromePrefsRef.current;
      const collapsed = cur.collapsedListIds.includes(listId)
        ? cur.collapsedListIds.filter((id) => id !== listId)
        : [...cur.collapsedListIds, listId];
      commitChromePrefs({ ...cur, collapsedListIds: collapsed });
    },
    [commitChromePrefs],
  );

  const toggleLabelsShowText = useCallback(() => {
    const cur = chromePrefsRef.current;
    commitChromePrefs({ ...cur, labelsShowText: !cur.labelsShowText });
  }, [commitChromePrefs]);

  const sortListByDue = useCallback(
    async (listId: string) => {
      const prefs = viewPrefsRef.current;
      const listCards = [...(cardsByListRef.current.get(listId) || [])].sort((a, b) => {
        if (!a.due_at && !b.due_at) return 0;
        if (!a.due_at) return 1;
        if (!b.due_at) return -1;
        return a.due_at.localeCompare(b.due_at);
      });
      if (listCards.length < 2) return;

      let last: number | null = null;
      const updates: { id: string; posicao: number }[] = [];
      for (const card of listCards) {
        const posicao = midPosition(last, null);
        last = posicao;
        updates.push({ id: card.id, posicao });
      }

      if (isPersonalListId(listId, prefs)) {
        const placements = { ...prefs.placements };
        for (const u of updates) {
          placements[u.id] = { listId, posicao: u.posicao };
        }
        commitViewPrefs({ ...prefs, placements }, true);
        toast.success("Ordenado por prazo");
        return;
      }

      setCards((prev) =>
        prev.map((c) => {
          const u = updates.find((x) => x.id === c.id);
          return u ? { ...c, posicao: u.posicao } : c;
        }),
      );

      for (const u of updates) {
        const card = listCards.find((c) => c.id === u.id);
        if (!card) continue;
        const { error } = await atualizarPosicaoCard(u.id, {
          list_id: card.list_id,
          posicao: u.posicao,
        });
        if (error) {
          toast.error(error.message);
          void boardQuery.refetch();
          return;
        }
      }
      toast.success("Ordenado por prazo");
    },
    [commitViewPrefs, boardQuery],
  );

  const convertListToPersonal = useCallback(
    async (listId: string) => {
      if (!user || !boardId) return;
      const list = lists.find((l) => l.id === listId);
      if (!list) return;
      const cardsHere = cards.filter((c) => c.list_id === listId);
      if (
        !await confirmar(
          cardsHere.length > 0
            ? `Tornar “${list.nome}” só sua? O time deixa de ver esta coluna. Os ${cardsHere.length} cartão(ões) ficam na sua etapa pessoal (e numa etapa oficial do time).`
            : `Tornar “${list.nome}” só sua? O time deixa de ver esta coluna.`,
        )
      ) {
        return;
      }
      const fallback =
        [...lists]
          .filter((l) => l.id !== listId)
          .sort((a, b) => a.posicao - b.posicao)
          .find((l) => !listaKanbanEhConcluida(l.nome)) ||
        lists.find((l) => l.id !== listId);
      if (!fallback) {
        toast.error("Crie outra etapa do time antes de tornar esta só sua.");
        return;
      }

      for (const card of cardsHere) {
        const { error } = await atualizarPosicaoCard(card.id, {
          list_id: fallback.id,
          posicao: card.posicao,
        });
        if (error) {
          toast.error(error.message);
          void boardQuery.refetch();
          return;
        }
      }
      setCards((prev) =>
        prev.map((c) => (c.list_id === listId ? { ...c, list_id: fallback.id } : c)),
      );

      const personalId = newPersonalListId();
      const prefs = viewPrefsRef.current;
      const placements = { ...prefs.placements };
      for (const card of cardsHere) {
        placements[card.id] = { listId: personalId, posicao: card.posicao };
      }
      commitViewPrefs(
        {
          personalLists: [
            ...prefs.personalLists,
            {
              id: personalId,
              nome: list.nome,
              posicao: list.posicao,
              cor: list.cor ?? null,
            },
          ],
          placements,
        },
        true,
      );

      const { error } = await arquivarLista(listId);
      if (error) {
        toast.error(error.message);
        void boardQuery.refetch();
        return;
      }
      setLists((prev) => prev.filter((l) => l.id !== listId));
      toast.success("Etapa agora é só sua — o time não vê mais esta coluna.");
    },
    [user, boardId, lists, cards, commitViewPrefs, boardQuery],
  );

  const setCardEmpresas = useCallback(
    async (card: Card, empresaIds: string[]) => {
      const next = [...new Set(empresaIds.filter((id) => canScopeEmpresa(id)))];
      const prevIds = metaByCard[card.id]?.empresaIds || (card.empresa_id ? [card.empresa_id] : []);
      const same =
        prevIds.length === next.length && prevIds.every((id) => next.includes(id));
      if (same) return;

      setMetaByCard((prev) => ({
        ...prev,
        [card.id]: {
          ...(prev[card.id] || emptyCardMeta()),
          empresaIds: next,
        },
      }));
      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id ? { ...c, empresa_id: next[0] || null } : c,
        ),
      );

      const result = await definirEmpresasDoCard(card.id, next);
      if (!result.ok) {
        const fail = result as { ok: false; message: string; kind: string };
        if (fail.kind === "empresa_column") {
          toast.error(
            "Rode supabase/kanban-card-empresa.sql e kanban-card-empresas.sql no Supabase.",
          );
        } else {
          toast.error(fail.message);
        }
        void boardQuery.refetch();
      }
    },
    [metaByCard, boardQuery],
  );

  const markCardDone = useCallback(
    async (card: Card) => {
      const doneList = lists.find((l) => listaKanbanEhConcluida(l.nome));
      if (!doneList) {
        toast.error("Nenhuma etapa de concluído neste quadro. Crie uma lista Concluído/Finalizado.");
        return;
      }
      if (card.list_id === doneList.id) return;

      const { data: listCards } = await buscarUltimaPosicaoNaLista(doneList.id);
      const last = listCards?.[0]?.posicao ?? null;
      const posicao = midPosition(last, null);
      const donePatch = completedAtPatchForListMove({
        listName: doneList.nome,
        currentCompletedAt: card.completed_at,
      });

      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id
            ? { ...c, list_id: doneList.id, posicao, ...donePatch }
            : c,
        ),
      );

      const { error } = await atualizarPosicaoCard(card.id, {
        list_id: doneList.id,
        posicao,
        ...donePatch,
        ...(card.archived ? { archived: false } : {}),
      });

      if (error) {
        toast.error(error.message);
        void boardQuery.refetch();
        return;
      }

      void sincronizarDemandaDoCard(card.id);
      toast.success("Cartão concluído");
    },
    [lists, boardQuery],
  );

  const createCardsInList = useCallback(
    async (listId: string, titles: string[]): Promise<number> => {
      let n = 0;
      for (const title of titles) {
        const ok = await createCardInList(listId, title);
        if (ok) n += 1;
      }
      if (n > 1) toast.success(`${n} cartões criados`);
      else if (n === 1) toast.success("Cartão criado");
      return n;
    },
    [createCardInList],
  );

  const markCardReopen = useCallback(async (card: Card) => {
    const prev = card.completed_at;
    setCards((c) => c.map((x) => (x.id === card.id ? { ...x, completed_at: null } : x)));
    const { error } = await persistirCard(card.id, { completed_at: null });
    if (error) {
      setCards((c) => c.map((x) => (x.id === card.id ? { ...x, completed_at: prev } : x)));
      toast.error(error.message);
      return;
    }
    toast.success("Cartão reaberto");
    setLiveMessage("Cartão reaberto");
  }, []);

  const toggleCardDone = useCallback(
    async (card: Card) => {
      if (card.completed_at) {
        await markCardReopen(card);
        return;
      }
      await markCardDone(card);
    },
    [markCardDone, markCardReopen],
  );

  const toggleAssignMe = useCallback(
    async (card: Card) => {
      if (!user) return;
      const meta = metaByCard[card.id];
      const mine = (meta?.members || []).find((m) => m.profile_id === user.id);
      if (mine) {
        const prevMembers = meta?.members || [];
        setMetaByCard((prev) => ({
          ...prev,
          [card.id]: {
            ...(prev[card.id] || emptyCardMeta()),
            members: prevMembers.filter((m) => m.id !== mine.id),
          },
        }));
        const { error } = await removerMembroDoCard(mine.id);
        if (error) {
          setMetaByCard((prev) => ({
            ...prev,
            [card.id]: { ...(prev[card.id] || emptyCardMeta()), members: prevMembers },
          }));
          toast.error(error.message);
          return;
        }
        toast.success("Você saiu do cartão");
        setLiveMessage("Você saiu do cartão");
        return;
      }
      const { data: memberRow, error, skipped } = await adicionarMembroAoCard(card.id, user.id);
      if (skipped) return;
      if (error || !memberRow) {
        toast.error(error?.message || "Falha ao atribuir");
        return;
      }
      const me = teamMembers.find((t) => t.profile_id === user.id);
      const row: CardMemberRow = {
        ...memberRow,
        profile: me
          ? { id: me.profile_id, nome: me.nome, email: me.email, avatar_url: me.avatar_url }
          : null,
      };
      setMetaByCard((prev) => ({
        ...prev,
        [card.id]: {
          ...(prev[card.id] || emptyCardMeta()),
          members: [...(prev[card.id]?.members || []), row],
        },
      }));
      toast.success("Cartão atribuído a você");
      setLiveMessage("Cartão atribuído a você");
    },
    [user, metaByCard, teamMembers],
  );

  const setCardDue = useCallback(async (card: Card, dueAt: string | null) => {
    const prev = card.due_at;
    setCards((c) => c.map((x) => (x.id === card.id ? { ...x, due_at: dueAt } : x)));
    const { error } = await persistirCard(card.id, { due_at: dueAt });
    if (error) {
      setCards((c) => c.map((x) => (x.id === card.id ? { ...x, due_at: prev } : x)));
      toast.error(error.message);
      return;
    }
    toast.success(dueAt ? "Prazo atualizado" : "Data removida");
  }, []);

  const renameCardTitle = useCallback(async (card: Card, titulo: string) => {
    const prev = card.titulo;
    setCards((c) => c.map((x) => (x.id === card.id ? { ...x, titulo } : x)));
    const { error } = await persistirCard(card.id, { titulo });
    if (error) {
      setCards((c) => c.map((x) => (x.id === card.id ? { ...x, titulo: prev } : x)));
      toast.error(error.message);
    }
  }, []);

  const moveCardByKeyboard = useCallback(
    async (cardId: string, dx: number, dy: number) => {
      const prefs = viewPrefsRef.current;
      const card = cards.find((c) => c.id === cardId);
      if (!card) return;
      const currentListId = effectiveListId(card.id, card.list_id, prefs);
      const colIdx = displayLists.findIndex((l) => l.id === currentListId);
      if (colIdx < 0) return;

      if (dx !== 0) {
        const nextCol = displayLists[colIdx + dx];
        if (!nextCol) return;
        const siblings = (cardsByList.get(nextCol.id) || []).filter((c) => c.id !== cardId);
        const after = siblings[0]?.posicao ?? null;
        const before = null;
        // insert at top of target for simplicity when moving columns
        const last = siblings.at(-1)?.posicao ?? null;
        const posicao = midPosition(last, null);
        // reuse drag end logic via atualizarPosicao
        const personalDest = !!nextCol.personal;
        if (personalDest) {
          commitViewPrefs(
            {
              ...prefs,
              placements: {
                ...prefs.placements,
                [cardId]: { listId: nextCol.id, posicao },
              },
            },
            true,
          );
          toast.success(`Movido para ${nextCol.nome}`);
          setLiveMessage(`Movido para ${nextCol.nome}`);
          return;
        }
        const nextPrefs: BoardViewPrefs = { ...prefs, placements: { ...prefs.placements } };
        delete nextPrefs.placements[cardId];
        commitViewPrefs(nextPrefs, true);
        const targetList = lists.find((l) => l.id === nextCol.id);
        const donePatch = completedAtPatchForListMove({
          listName: targetList?.nome,
          currentCompletedAt: card.completed_at,
        });
        setCards((prev) =>
          prev.map((c) =>
            c.id === cardId ? { ...c, list_id: nextCol.id, posicao, ...donePatch } : c,
          ),
        );
        const { error } = await atualizarPosicaoCard(cardId, {
          list_id: nextCol.id,
          posicao,
          ...donePatch,
        });
        if (error) {
          toast.error(error.message);
          void boardQuery.refetch();
          return;
        }
        void sincronizarDemandaDoCard(cardId);
        toast.success(`Movido para ${nextCol.nome}`);
        setLiveMessage(`Movido para ${nextCol.nome}`);
        return;
      }

      if (dy !== 0) {
        const siblings = [...(cardsByList.get(currentListId) || [])];
        const i = siblings.findIndex((c) => c.id === cardId);
        const j = i + dy;
        if (i < 0 || j < 0 || j >= siblings.length) return;
        const ordered = arrayMove(siblings, i, j);
        const before = ordered[j - 1]?.posicao ?? null;
        const after = ordered[j + 1]?.posicao ?? null;
        const posicao = midPosition(before, after);
        const personal = isPersonalListId(currentListId, prefs);
        if (personal) {
          commitViewPrefs(
            {
              ...prefs,
              placements: {
                ...prefs.placements,
                [cardId]: { listId: currentListId, posicao },
              },
            },
            true,
          );
          setLiveMessage("Ordem atualizada");
          return;
        }
        setCards((prev) =>
          prev.map((c) => (c.id === cardId ? { ...c, posicao } : c)),
        );
        const { error } = await atualizarPosicaoCard(cardId, {
          list_id: card.list_id,
          posicao,
        });
        if (error) {
          toast.error(error.message);
          void boardQuery.refetch();
          return;
        }
        setLiveMessage("Ordem atualizada");
      }
    },
    [cards, displayLists, cardsByList, lists, commitViewPrefs, boardQuery],
  );

  const renameList = useCallback(
    async (listId: string, nome: string) => {
      if (isPersonalListId(listId, viewPrefsRef.current)) {
        commitViewPrefs(
          {
            ...viewPrefsRef.current,
            personalLists: viewPrefsRef.current.personalLists.map((l) =>
              l.id === listId ? { ...l, nome } : l,
            ),
          },
          true,
        );
        return;
      }
      const { data, error } = await renomearLista(listId, nome);
      if (error) {
        toast.error(error.message);
        return;
      }
      setLists((prev) => prev.map((l) => (l.id === listId ? data : l)));
    },
    [commitViewPrefs],
  );

  const archiveList = useCallback(
    async (listId: string) => {
      if (isPersonalListId(listId, viewPrefsRef.current)) {
        const prefs = viewPrefsRef.current;
        const parked = Object.values(prefs.placements).filter((p) => p.listId === listId).length;
        if (
          !await confirmar(
            parked > 0
              ? `Remover esta etapa pessoal? Os ${parked} cartão(ões) voltam para a etapa oficial do time.`
              : "Remover esta etapa pessoal?",
          )
        ) {
          return;
        }
        const placements = { ...prefs.placements };
        for (const [cardId, p] of Object.entries(placements)) {
          if (p.listId === listId) delete placements[cardId];
        }
        commitViewPrefs(
          {
            personalLists: prefs.personalLists.filter((l) => l.id !== listId),
            placements,
          },
          true,
        );
        toast.success("Etapa pessoal removida");
        return;
      }
      const count = cards.filter((c) => c.list_id === listId).length;
      if (
        !await confirmar(
          count > 0
            ? `Arquivar esta etapa com ${count} cartão(ões)? Os cartões também deixam de aparecer.`
            : "Arquivar esta etapa?",
        )
      ) {
        return;
      }
      const { error } = await arquivarLista(listId);
      if (error) {
        toast.error(error.message);
        return;
      }
      if (count > 0) {
        await arquivarCardsDaLista(listId);
        setCards((prev) => prev.filter((c) => c.list_id !== listId));
      }
      setLists((prev) => prev.filter((l) => l.id !== listId));
      invalidateArchived();
      toast.success("Etapa arquivada");
    },
    [cards, commitViewPrefs, invalidateArchived],
  );

  const addList = async () => {
    if (!boardId || !user) return;
    const nome = window.prompt("Nome da nova etapa:");
    if (!nome?.trim()) return;
    const last = [...lists].sort((a, b) => a.posicao - b.posicao).at(-1)?.posicao ?? null;
    const posicao = midPosition(last, null);
    const { data, error } = await criarLista({
      boardId,
      nome: nome.trim(),
      posicao,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setLists((prev) => [...prev, data]);
    toast.success("Etapa adicionada");
  };

  const addPersonalList = () => {
    const nome = window.prompt("Nome da etapa (só você vê):");
    if (!nome?.trim()) return;
    const prefs = viewPrefsRef.current;
    const lastTeam = [...lists].sort((a, b) => a.posicao - b.posicao).at(-1)?.posicao ?? null;
    const lastPers =
      [...prefs.personalLists].sort((a, b) => a.posicao - b.posicao).at(-1)?.posicao ?? null;
    const last =
      lastTeam == null
        ? lastPers
        : lastPers == null
          ? lastTeam
          : Math.max(lastTeam, lastPers);
    commitViewPrefs(
      {
        ...prefs,
        personalLists: [
          ...prefs.personalLists,
          {
            id: newPersonalListId(),
            nome: nome.trim(),
            posicao: midPosition(last, null),
          },
        ],
      },
      true,
    );
    toast.success("Etapa pessoal criada — só você vê esta coluna.");
  };

  const setBoardCover = async (background: string) => {
    if (!board) return;
    const { data, error } = await atualizarCapaBoard(board.id, background);
    if (error) {
      toast.error(error.message);
      return;
    }
    setBoard(data);
    toast.success("Capa do quadro atualizada");
  };

  useEffect(() => {
    const isEditable = (t: EventTarget | null) => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        t.isContentEditable
      );
    };

    const onKey = (e: KeyboardEvent) => {
      if (isEditable(e.target)) {
        if (e.key === "Escape") {
          setShortcutsOpen(false);
        }
        return;
      }
      if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.key === "Escape") {
        setShortcutsOpen(false);
        setComposeTargetListId(null);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === "f" || e.key === "F") {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        setFilterOpen(true);
        return;
      }
      if (e.key === "q" || e.key === "Q") {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        commitUrlFilters({ ...urlFilters, apenasMinhas: !urlFilters.apenasMinhas });
        return;
      }
      if (e.key === "n" || e.key === "N") {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        const focusCard = document.activeElement?.closest?.("[data-card-id]") as HTMLElement | null;
        const focusId = focusCard?.getAttribute("data-card-id");
        let listId = displayLists[0]?.id;
        if (focusId) {
          const c = cards.find((x) => x.id === focusId);
          if (c) listId = effectiveListId(c.id, c.list_id, viewPrefsRef.current);
        }
        if (listId) {
          setComposeTargetListId(listId);
          setComposeRequestId((n) => n + 1);
        }
        return;
      }

      const focusCard = document.activeElement?.closest?.("[data-card-id]") as HTMLElement | null;
      const cardId = focusCard?.getAttribute("data-card-id");
      if (!cardId) return;
      const card = cards.find((c) => c.id === cardId);
      if (!card) return;

      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        void toggleCardDone(card);
        return;
      }
      if (e.key === "e" || e.key === "E") {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        // dispara edição via clique no botão pencil do cartão focado
        const editBtn = focusCard?.querySelector('[title="Editar título (E)"]') as HTMLButtonElement | null;
        editBtn?.click();
        return;
      }
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        void moveCardByKeyboard(cardId, e.key === "ArrowLeft" ? -1 : 1, 0);
        return;
      }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        void moveCardByKeyboard(cardId, 0, e.key === "ArrowUp" ? -1 : 1);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    urlFilters,
    commitUrlFilters,
    displayLists,
    cards,
    toggleCardDone,
    moveCardByKeyboard,
  ]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Abrindo quadro...
      </div>
    );
  }

  if (!board) {
    return (
      <div className="text-center py-16 space-y-3">
        <p className="text-muted-foreground">Quadro não encontrado ou sem acesso.</p>
        <Button asChild variant="outline">
          <Link to={QUADROS_ESCOLHER_PATH}>Voltar</Link>
        </Button>
      </div>
    );
  }

  const lightBoard = isLightBoardBackground(board.background);

  return (
    <div className="flex-1 min-h-0 flex flex-col h-full w-full">
      <div
        className={cn(
          "flex-1 min-h-0 flex flex-col overflow-hidden",
          lightBoard ? "text-foreground" : "text-white",
        )}
        style={{ background: boardBackgroundCss(board.background) }}
      >
        <BoardToolbar
          lightBoard={lightBoard}
          boardNome={board.nome}
          teamNome={teamNome}
          boards={teamBoards}
          currentBoardId={board.id}
          onSelectBoard={(id) => navigate(`/quadros/board/${id}`)}
          teamMembers={(boardTeamMembers.length ? boardTeamMembers : teamMembers).map(
            (m) => ({
              id: m.profile_id,
              nome: m.nome,
              email: m.email,
              avatar_url: m.avatar_url,
            }),
          )}
          filters={urlFilters}
          labels={filterLabels}
          shownCount={matchingCardIds.size}
          totalCount={visibleCards.length}
          searchInputRef={searchInputRef}
          filterOpen={filterOpen}
          onFilterOpenChange={setFilterOpen}
          onChangeFilters={commitUrlFilters}
          onClearFilters={clearUrlFilters}
          archivedCount={archivedCountQuery.data ?? 0}
          onOpenArchived={() => setArchivedOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          labelsShowText={chromePrefs.labelsShowText}
          onToggleLabelsShowText={toggleLabelsShowText}
          boardBackground={board.background}
          onSetCover={(id) => void setBoardCover(id)}
          filtroEmpresaAtivo={filtroEmpresaAtivo}
          onToggleTodasEmpresas={() => {
            setFiltroEmpresas(null);
            setFiltroSemEmpresa(false);
          }}
          empresasPopover={
            <>
              <DropdownMenuLabel className="px-1.5 py-1 text-caption font-medium text-muted-foreground">
                Empresas
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => {
                  setFiltroEmpresas(null);
                  setFiltroSemEmpresa(false);
                }}
              >
                Todas
              </DropdownMenuItem>
              <DropdownMenuCheckboxItem
                checked={filtroSemEmpresa}
                onCheckedChange={(v) => {
                  const on = v === true;
                  setFiltroSemEmpresa(on);
                  if (on && filtroEmpresas === null) setFiltroEmpresas(new Set());
                  if (!on && filtroEmpresas && filtroEmpresas.size === 0) {
                    setFiltroEmpresas(null);
                  }
                }}
              >
                Sem empresa
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              {empresas.map((emp) => {
                const checked = filtroEmpresas?.has(emp.id) ?? false;
                return (
                  <DropdownMenuCheckboxItem
                    key={emp.id}
                    checked={checked}
                    onCheckedChange={(v) => {
                      const on = v === true;
                      setFiltroEmpresas((prev) => {
                        const next = new Set(prev || []);
                        if (on) next.add(emp.id);
                        else next.delete(emp.id);
                        if (next.size === 0 && !filtroSemEmpresa) return null;
                        return next;
                      });
                    }}
                    className="gap-2"
                  >
                    <EmpresaLogo
                      empresa={emp}
                      className="h-4 w-4"
                      imgClassName="max-h-3 max-w-3"
                    />
                    <span className="truncate">{emp.nome_curto || emp.nome}</span>
                  </DropdownMenuCheckboxItem>
                );
              })}
            </>
          }
        />
        <div className="sr-only" aria-live="polite">
          {liveMessage}
        </div>

        {/* h-0 + flex-1 força altura definida: sem isso max-h-full das colunas não limita e a lista “atravessa” a tela. */}
        <div className="h-0 min-h-0 flex-1 overflow-x-auto overflow-y-hidden px-3.5 pb-3.5 pt-1.5">
          <DndContext
            sensors={sensors}
            collisionDetection={boardCollisionDetection}
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
            // Always, não WhileDragging: os cards mudam de coluna/ordem DURANTE o
            // arrasto, então os rects precisam ser remedidos a cada render — senão
            // a colisão compara o ponteiro com posições do início do arrasto.
            measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
            autoScroll={{ threshold: { x: 0.12, y: 0.16 }, acceleration: 12 }}
          >
            <SortableContext
              items={displayLists.map((l) => listColSortId(l.id))}
              strategy={horizontalListSortingStrategy}
            >
              <div className="flex h-full min-h-0 min-w-min items-stretch gap-2.5 max-[900px]:snap-x max-[900px]:snap-mandatory">
                {displayLists.map((list) => (
                  <div
                    key={list.id}
                    className="flex min-h-0 max-[900px]:w-[84vw] max-[900px]:snap-start max-[900px]:shrink-0"
                  >
                    <ListColumn
                      list={list}
                      listNames={officialListNames}
                      cards={cardsByList.get(list.id) || NO_CARDS}
                      labels={boardLabels}
                      metaByCard={metaByCard}
                      empresas={empresas}
                      demandaCardIds={demandaCardIds}
                      filtersActive={filtersActive}
                      creating={saving}
                      userId={user?.id}
                      composeRequestId={composeTargetListId === list.id ? composeRequestId : 0}
                      collapsed={
                        chromePrefs.collapsedListIds.includes(list.id) &&
                        !(
                          (urlFilters.q || "").trim() &&
                          (cardsByList.get(list.id) || []).length > 0
                        )
                      }
                      labelsShowText={chromePrefs.labelsShowText}
                      onToggleCollapse={toggleCollapse}
                      onToggleLabelsText={toggleLabelsShowText}
                      onCreateCards={createCardsInList}
                      onOpenCard={openEditingCard}
                      onRename={renameList}
                      onArchive={archiveList}
                      onConvertPersonal={convertListToPersonal}
                      onSetColor={setListColor}
                      onSortByDue={sortListByDue}
                      onToggleDone={toggleCardDone}
                      onToggleAssignMe={toggleAssignMe}
                      onSetDue={setCardDue}
                      onRenameTitle={renameCardTitle}
                    />
                  </div>
                ))}
                <div className="flex w-[286px] shrink-0 flex-col gap-2 self-start max-[900px]:w-[84vw]">
                  <button
                    type="button"
                    onClick={() => void addList()}
                    className={cn("flex h-11 items-center gap-2 rounded-[14px] border border-dashed px-4 text-left text-sm font-medium transition-colors", lightBoard ? "border-border bg-card/80 text-foreground hover:bg-muted" : "border-white/25 bg-white/5 text-white/80 hover:bg-white/10")}
                  >
                    <Plus className="h-4 w-4" />
                    Adicionar etapa (time)
                  </button>
                  <button
                    type="button"
                    onClick={addPersonalList}
                    className={cn("flex h-11 items-center gap-2 rounded-[14px] border border-dashed border-primary/40 bg-primary/10 px-4 text-left text-sm font-medium transition-colors hover:bg-primary/15", lightBoard ? "text-foreground" : "text-white/90")}
                    title="Só você vê esta coluna no quadro"
                  >
                    <User className="h-4 w-4 text-coprel-lime" />
                    Etapa só minha
                  </button>
                </div>
              </div>
            </SortableContext>
            {createPortal(
              <DragOverlay dropAnimation={CARD_DROP_ANIMATION}>
                {activeDrag ? (
                  <div className="origin-top-left scale-[1.03] rotate-[1.6deg] cursor-grabbing will-change-transform">
                    <CardView
                      preview
                      card={activeDrag.card}
                      labels={boardLabels}
                      listName={activeDrag.listName}
                      listNames={lists.map((l) => l.nome)}
                      meta={activeDrag.meta}
                      empresas={empresas}
                      fromDemanda={activeDrag.fromDemanda}
                      labelsShowText={chromePrefs.labelsShowText}
                      /* 266px = coluna 286 − px-2.5×2 da área de cards. */
                      className="w-[266px] pointer-events-none"
                    />
                  </div>
                ) : null}
              </DragOverlay>,
              document.body,
            )}
          </DndContext>
        </div>
      </div>

      {editingCard && user && (
        <CardDetailDialog
          key={editingCard.id}
          card={cards.find((c) => c.id === editingCard.id) || editingCard}
          lists={lists}
          boardLabels={boardLabels}
          teamMembers={teamMembers}
          boardTeamMembers={boardTeamMembers}
          currentUserId={user.id}
          open={!!editingCard}
          dismissLocked={dismissLocked}
          initialMembers={metaByCard[editingCard.id]?.members}
          initialLabelIds={metaByCard[editingCard.id]?.labelIds}
          onOpenChange={(o) => {
            if (!o) closeEditingCard();
          }}
          onCardUpdated={(updated) => {
            const wasArchived = editingCard?.archived;
            upsertActiveCard(updated);
            if (wasArchived && !updated.archived) invalidateArchived();
            setEditingCard((prev) => (prev?.id === updated.id ? updated : prev));
          }}
          onCardArchived={(id) => {
            setCards((prev) => prev.filter((c) => c.id !== id));
            setEditingCard(null);
            clearCardQuery();
            invalidateArchived();
          }}
          onLabelsChanged={setBoardLabels}
          onMembersMetaChanged={handleMembersMetaChanged}
          onLabelsMetaChanged={handleLabelsMetaChanged}
          empresaIds={
            editingCard
              ? metaByCard[editingCard.id]?.empresaIds ||
                (editingCard.empresa_id ? [editingCard.empresa_id] : [])
              : []
          }
          onEmpresasMetaChanged={handleEmpresasMetaChanged}
        />
      )}

      {boardId ? (
        <ArchivedCardsSheet
          boardId={boardId}
          lists={lists}
          open={archivedOpen}
          onOpenChange={setArchivedOpen}
          onView={(card) => {
            setArchivedOpen(false);
            openEditingCard(card);
          }}
          onRestored={(card) => {
            upsertActiveCard(card);
            setEditingCard((prev) => (prev?.id === card.id ? card : prev));
          }}
        />
      ) : null}

      <BuscarCardsDialog open={buscarCardsOpen} onOpenChange={setBuscarCardsOpen} />
      <BoardShortcutsHelp open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
