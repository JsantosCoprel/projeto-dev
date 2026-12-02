import { CriadoPor } from "@/components/shared/CriadoPor";
import { forwardRef, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft,
  Archive,
  ArchiveRestore,
  Calendar as CalendarIcon,
  Check,
  CheckSquare,
  Clock,
  Download,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Paperclip,
  Pencil,
  Play,
  Plus,
  Link2,
  Reply,
  Share2,
  Tag,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { useEmpresa } from "@/contexts/EmpresaContext";
import { EmpresaLogo } from "@/components/EmpresaLogo";
import { canScopeEmpresa, findEmpresaById } from "@/lib/empresas";
import {
  COVER_COLORS,
  cardPrazoAtrasado,
  completedAtPatchForListMove,
  coverColor,
  initials,
  isColumnMissingError,
  isKanbanDetailSchemaMissing,
  isSchemaMissingError,
  isTableMissing,
  labelTextColor,
  listaKanbanEhConcluida,
  noteQueryError,
  type BoardLabel,
  type CardAttachment,
  type CardComment,
  type CardMemberRow,
  type Checklist,
  type ChecklistItem,
  type TeamMemberOption,
  itemChecklistAtrasado,
} from "@/lib/kanban-card";
import { midPosition } from "@/lib/kanban";
import { isEtapaLabel } from "@/lib/kanban-etiquetas";
import {
  adicionarLabelAoCard,
  atualizarItemChecklist,
  atualizarItemChecklistSemSelect,
  arquivarCard,
  buscarPerfilPorId,
  buscarUltimaPosicaoNaLista,
  cardExtrasCache,
  criarChecklist,
  criarComentario,
  criarItemChecklist,
  criarLabelDoBoard,
  deletarAnexoCard,
  deletarChecklist,
  deletarComentario,
  deletarEmpresasDoCard,
  deletarItemChecklist,
  fetchCardExtras,
  getFreshExtras,
  inserirEmpresasDoCard,
  inserirMembroDoCard,
  persistirCard,
  removerAnexoStorage,
  removerLabelDoCard,
  removerMembroDoCard,
  renomearChecklist,
  restoreArchivedCard,
  kanbanRichHtmlEquivalent,
  openKanbanAttachment,
  resignKanbanImagesInHtml,
  signAttachmentLinks,
  uploadAnexoDoCard,
  type AttachmentWithLink,
  type ChecklistWithItems,
} from "@/services/kanbanService";
import { rebuildSlaFromQuadros } from "@/services/slaMarketingService";
import { EmojiPickerField } from "@/components/ui/EmojiPickerField";
import {
  expedienteLabel,
  formatarMinutosUteis,
  minutosUteis,
} from "@/lib/tempo-util";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { PeoplePicker } from "@/components/kanban/PeoplePicker";
import { MentionTextarea } from "@/components/kanban/MentionTextarea";
import { RichTextContent } from "@/components/kanban/RichTextContent";
import {
  extractMentionIds,
  mentionsForStorage,
  mentionsToDisplay,
} from "@/lib/mentions";
import { htmlHasContent } from "@/lib/rich-text";
import {
  notifyMentions,
  notifyCommentReply,
  notifyCardMemberAdded,
  notifyCardShared,
  notifyChecklistAssigned,
  notifyChecklistReady,
} from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { entraNoFluxoEventos } from "@/lib/fluxo-eventos";
import { buscarFeira } from "@/services/eventoFluxoService";

/** Re-export para callers legados (NotificationsBell). */
export { invalidateCardExtrasCache } from "@/services/kanbanService";

const CardRichTextEditor = lazy(() =>
  import("@/components/kanban/CardRichTextEditor").then((m) => ({
    default: m.CardRichTextEditor,
  })),
);

const CommentRichTextEditor = lazy(() =>
  import("@/components/kanban/CommentRichTextEditor").then((m) => ({
    default: m.CommentRichTextEditor,
  })),
);

type Card = Tables<"cards">;
type BoardList = Tables<"board_lists">;

/**
 * Precisa ficar fora do componente (com forwardRef) para o Popover
 * conseguir "asChild" nele — declarado dentro do componente, o React não
 * consegue encaminhar a ref pro <button> real, e o Popover simplesmente não
 * abre (o clique parece não fazer nada).
 */
const ActionBtn = forwardRef<
  HTMLButtonElement,
  {
    icon: LucideIcon;
    label: string;
    active?: boolean;
    disabled?: boolean;
    onClick?: () => void;
  }
>(({ icon: Icon, label, active, disabled, onClick }, ref) => (
  <button
    ref={ref}
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={cn(
      "flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-[0.9375rem] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
      active ? "bg-secondary text-foreground" : "bg-muted/70 text-foreground hover:bg-muted"
    )}
  >
    <Icon className="h-5 w-5 shrink-0 opacity-70" />
    {label}
  </button>
));
ActionBtn.displayName = "ActionBtn";

function ChipEventoFluxo({ feiraId }: { feiraId: string }) {
  const q = useQuery({
    queryKey: ["card-feira-nome", feiraId],
    queryFn: () => buscarFeira(feiraId),
    staleTime: 60_000,
  });
  const feira = q.data;
  if (
    !feira ||
    !entraNoFluxoEventos({ categoriaNome: feira.categoria_nome, nome: feira.nome })
  ) {
    return null;
  }
  return (
    <Link
      to={`/fluxo-eventos/${feiraId}`}
      className="inline-flex w-fit items-center rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-caption font-medium text-foreground hover:bg-muted"
    >
      Evento: {feira.nome}
    </Link>
  );
}

type Props = {
  card: Card;
  lists: BoardList[];
  boardLabels: BoardLabel[];
  teamMembers: TeamMemberOption[];
  /** Só team_members do quadro — compartilhar (destinatário precisa ver o card). */
  boardTeamMembers?: TeamMemberOption[];
  currentUserId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCardUpdated: (card: Card) => void;
  onCardArchived: (cardId: string) => void;
  onLabelsChanged: (labels: BoardLabel[]) => void;
  onMembersMetaChanged: (cardId: string, members: CardMemberRow[]) => void;
  onLabelsMetaChanged: (cardId: string, labelIds: string[]) => void;
  /** Empresas do card (multi). */
  empresaIds?: string[];
  onEmpresasMetaChanged?: (cardId: string, empresaIds: string[]) => void;
  /** Impede fechar por clique fora / Escape (deep link vindo do Início). */
  dismissLocked?: boolean;
  /** Membros/etiquetas que o quadro já tem, para o header não abrir vazio. */
  initialMembers?: CardMemberRow[];
  initialLabelIds?: string[];
};

type Panel =
  | "members"
  | "share"
  | "labels"
  | "dates"
  | "checklist"
  | "cover"
  | "attachments"
  | null;

export function CardDetailDialog({
  card,
  lists,
  boardLabels,
  teamMembers,
  boardTeamMembers,
  currentUserId,
  open,
  onOpenChange,
  onCardUpdated,
  onCardArchived,
  onLabelsChanged,
  onMembersMetaChanged,
  onLabelsMetaChanged,
  empresaIds: empresaIdsProp,
  onEmpresasMetaChanged,
  dismissLocked = false,
  initialMembers,
  initialLabelIds,
}: Props) {
  const { empresas } = useEmpresa();
  const [titulo, setTitulo] = useState(card.titulo);
  const [empresaId, setEmpresaId] = useState<string>(card.empresa_id || "__none__");
  const [selectedEmpresaIds, setSelectedEmpresaIds] = useState<string[]>(() => {
    if (empresaIdsProp?.length) return empresaIdsProp;
    return card.empresa_id ? [card.empresa_id] : [];
  });
  /** Valor persistido (com tokens `@[Nome](uuid)`). */
  const [descricao, setDescricao] = useState(card.descricao || "");
  /** Rascunho editável (só `@Nome`, sem UUID). */
  const [descDraft, setDescDraft] = useState(() =>
    mentionsToDisplay(card.descricao || ""),
  );
  const [editingDesc, setEditingDesc] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingExtra, setLoadingExtra] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  /** Pessoas já notificadas neste diálogo (compartilhar). */
  const [sharedThisSession, setSharedThisSession] = useState<string[]>([]);

  /** Preferir equipe do quadro; se só eu estiver nela, cai na lista ampla (como Membros). */
  const sharePeople = (() => {
    const fromBoard = (boardTeamMembers || []).filter(
      (p) => p.profile_id !== currentUserId,
    );
    if (fromBoard.length) return fromBoard;
    return teamMembers.filter((p) => p.profile_id !== currentUserId);
  })();

  const [members, setMembers] = useState<CardMemberRow[]>(() => initialMembers ?? []);
  const [labelIds, setLabelIds] = useState<string[]>(() => initialLabelIds ?? []);
  const [checklists, setChecklists] = useState<ChecklistWithItems[]>([]);
  const [comments, setComments] = useState<CardComment[]>([]);
  const [attachments, setAttachments] = useState<AttachmentWithLink[]>([]);
  const [uploading, setUploading] = useState(false);
  const [commentHtml, setCommentHtml] = useState("");
  /** Comentário ao qual a próxima mensagem responde (UI + parent_id). */
  const [replyingTo, setReplyingTo] = useState<CardComment | null>(null);
  const [newItemText, setNewItemText] = useState<Record<string, string>>({});
  const [newLabelNome, setNewLabelNome] = useState("");
  const [newLabelCor, setNewLabelCor] = useState("#5BA4CF");
  const [newLabelEmoji, setNewLabelEmoji] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("12:00");
  const [temposSchemaMissing, setTemposSchemaMissing] = useState(false);
  const [assigneePopoverItemId, setAssigneePopoverItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemText, setEditingItemText] = useState("");
  /** Rascunho do prazo enquanto o input type=date está em foco (evita reset ao digitar o ano). */
  const [dueDraft, setDueDraft] = useState<{ itemId: string; value: string } | null>(null);
  const descTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const descBusyRef = useRef(false);
  const [descSaved, setDescSaved] = useState(false);

  /** Portamos popovers para dentro deste nó — ver comentário em ui/popover.tsx. */
  const dialogContentRef = useRef<HTMLDivElement>(null);
  /** Guarda scrollTop ao abrir/fechar popover de responsável (evita salto ao topo). */
  const dialogScrollTopRef = useRef(0);

  const rememberDialogScroll = () => {
    const el = dialogContentRef.current;
    if (el) dialogScrollTopRef.current = el.scrollTop;
  };

  const restoreDialogScroll = () => {
    const el = dialogContentRef.current;
    const top = dialogScrollTopRef.current;
    if (!el) return;
    el.scrollTop = top;
    requestAnimationFrame(() => {
      if (dialogContentRef.current) dialogContentRef.current.scrollTop = top;
    });
  };

  const onMembersMetaRef = useRef(onMembersMetaChanged);
  const onLabelsMetaRef = useRef(onLabelsMetaChanged);
  const onLabelsChangedRef = useRef(onLabelsChanged);
  onMembersMetaRef.current = onMembersMetaChanged;
  onLabelsMetaRef.current = onLabelsMetaChanged;
  onLabelsChangedRef.current = onLabelsChanged;

  const initialMembersRef = useRef(initialMembers);
  const initialLabelIdsRef = useRef(initialLabelIds);
  initialMembersRef.current = initialMembers;
  initialLabelIdsRef.current = initialLabelIds;

  /** Descarta respostas de um card anterior se o usuário trocar de card no meio da busca. */
  const loadSeqRef = useRef(0);

  /** Só reinicia sessão de edição ao trocar de card / abrir o dialog. */
  useEffect(() => {
    if (!open) return;
    setEditingDesc(false);
    setPanel(null);
    setDescSaved(false);
    setTitulo(card.titulo);
    setEmpresaId(card.empresa_id || "__none__");
    setSelectedEmpresaIds(
      empresaIdsProp?.length
        ? empresaIdsProp
        : card.empresa_id
          ? [card.empresa_id]
          : [],
    );
    setDescricao(card.descricao || "");
    setDescDraft(mentionsToDisplay(card.descricao || ""));
    if (card.due_at) {
      const d = parseISO(card.due_at);
      setDueDate(format(d, "yyyy-MM-dd"));
      setDueTime(format(d, "HH:mm"));
    } else {
      setDueDate("");
      setDueTime("12:00");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao mudar card/abrir
  }, [card.id, open]);

  /** Soft-sync do pai; não sobrescreve draft nem fecha o editor enquanto digita. */
  useEffect(() => {
    if (!open) return;
    setTitulo(card.titulo);
    setEmpresaId(card.empresa_id || "__none__");
    setSelectedEmpresaIds(
      empresaIdsProp?.length
        ? empresaIdsProp
        : card.empresa_id
          ? [card.empresa_id]
          : [],
    );
    if (!editingDesc) {
      setDescricao(card.descricao || "");
      setDescDraft(mentionsToDisplay(card.descricao || ""));
    }
    if (card.due_at) {
      const d = parseISO(card.due_at);
      setDueDate(format(d, "yyyy-MM-dd"));
      setDueTime(format(d, "HH:mm"));
    } else {
      setDueDate("");
      setDueTime("12:00");
    }
  }, [
    card.titulo,
    card.descricao,
    card.due_at,
    card.start_at,
    card.empresa_id,
    empresaIdsProp,
    editingDesc,
    open,
  ]);

  const warnTemposSchema = (error: unknown) => {
    if (!isColumnMissingError(error)) return false;
    setTemposSchemaMissing(true);
    toast.error(
      "Aplique o SQL supabase/kanban-checklist-tempos.sql no Supabase para responsável e tempos.",
    );
    return true;
  };

  const patchChecklistItem = (
    checklistId: string,
    itemId: string,
    patch: Partial<ChecklistItem>,
  ) => {
    setChecklists((prev) =>
      prev.map((c) =>
        c.id !== checklistId
          ? c
          : {
              ...c,
              items: c.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)),
            },
      ),
    );
  };

  const loadExtras = useCallback(async () => {
    const cardId = card.id;
    const seq = ++loadSeqRef.current;
    const isCurrent = () => seq === loadSeqRef.current;

    const fillSignedLinks = async (list: AttachmentWithLink[]) => {
      const signed = await signAttachmentLinks(list);
      if (signed === list || !isCurrent()) return;
      const byId = new Map(signed.map((a) => [a.id, a.downloadUrl]));
      // Patch por id: não apaga anexo enviado enquanto assinava
      setAttachments((prev) =>
        prev.map((a) =>
          byId.has(a.id) && byId.get(a.id) !== a.downloadUrl
            ? { ...a, downloadUrl: byId.get(a.id) ?? null }
            : a,
        ),
      );
    };

    const cached = getFreshExtras(cardId);
    if (cached) {
      setMembers(cached.members);
      onMembersMetaRef.current(cardId, cached.members);
      setLabelIds(cached.labelIds);
      onLabelsMetaRef.current(cardId, cached.labelIds);
      setChecklists(cached.checklists);
      setComments(cached.comments);
      setAttachments(cached.attachments);
      setSchemaMissing(cached.schemaMissing);
      setLoadingExtra(false);
      void fillSignedLinks(cached.attachments);
      return;
    }

    // Seed imediato com o que o quadro já sabe
    setMembers(initialMembersRef.current ?? []);
    setLabelIds(initialLabelIdsRef.current ?? []);
    setChecklists([]);
    setComments([]);
    setAttachments([]);
    setCommentHtml("");
    setReplyingTo(null);
    setLoadingExtra(true);

    try {
      const res = await fetchCardExtras(cardId);
      if (!isCurrent()) return;

      // Tudo depois do await no mesmo tick: o React 18 agrupa num único render
      if (res.members) {
        setMembers(res.members);
        onMembersMetaRef.current(cardId, res.members);
      }
      if (res.labelIds) {
        setLabelIds(res.labelIds);
        onLabelsMetaRef.current(cardId, res.labelIds);
      }
      setChecklists(res.checklists);
      setComments(res.comments);
      setAttachments(res.attachments);
      setSchemaMissing(res.schemaMissing);
      setLoadingExtra(false);

      // Links assinados chegam depois, sem segurar o spinner
      void fillSignedLinks(res.attachments);
    } catch {
      if (!isCurrent()) return;
      setSchemaMissing(true);
      setLoadingExtra(false);
    }
  }, [card.id]);

  useEffect(() => {
    if (open) void loadExtras();
  }, [open, loadExtras]);

  // Mantém o cache em memória atualizado a cada edição, para que reabrir o
  // cartão logo em seguida (ou outro componente que o abra) veja os dados
  // mais recentes sem esperar rede.
  useEffect(() => {
    if (!open || loadingExtra) return;
    cardExtrasCache.set(card.id, {
      members,
      labelIds,
      checklists,
      comments,
      attachments,
      schemaMissing,
      ts: Date.now(),
    });
  }, [
    open,
    loadingExtra,
    card.id,
    members,
    labelIds,
    checklists,
    comments,
    attachments,
    schemaMissing,
  ]);

  const requireSchema = (feature: string) => {
    if (!isKanbanDetailSchemaMissing() && !schemaMissing) return true;
    toast.error(
      `${feature} precisa do SQL no Supabase (kanban-card-detail.sql / kanban-anexos.sql).`
    );
    return false;
  };

  const listNames = useMemo(() => lists.map((l) => l.nome), [lists]);
  const activeLabels = useMemo(
    () =>
      boardLabels.filter(
        (l) => labelIds.includes(l.id) && !isEtapaLabel(l.nome, listNames),
      ),
    [boardLabels, labelIds, listNames],
  );
  const outrasLabels = useMemo(
    () => boardLabels.filter((l) => !isEtapaLabel(l.nome, listNames)),
    [boardLabels, listNames],
  );

  const currentList = lists.find((l) => l.id === card.list_id);
  const cover = coverColor(card.cover_url);

  const persistCard = async (patch: Partial<Card>) => {
    const { data, error } = await persistirCard(card.id, patch);
    if (error) {
      if (
        patch.empresa_id !== undefined &&
        (isColumnMissingError(error) || /empresa_id/i.test(error.message || ""))
      ) {
        toast.error("Rode supabase/kanban-card-empresa.sql no Supabase.");
      } else {
        toast.error(error.message);
      }
      return null;
    }
    onCardUpdated(data!);
    return data;
  };

  const saveTitle = async () => {
    if (!titulo.trim()) return;
    if (titulo.trim() === card.titulo) return;
    setSaving(true);
    await persistCard({ titulo: titulo.trim() });
    setSaving(false);
  };

  const saveEmpresas = async (nextIds: string[]) => {
    const next = [...new Set(nextIds.filter((id) => canScopeEmpresa(id)))];
    setSelectedEmpresaIds(next);
    setEmpresaId(next[0] || "__none__");
    setSaving(true);

    const primary = next[0] || null;
    let ok = true;

    if (!isTableMissing("card_empresas")) {
      const { error: delErr } = await deletarEmpresasDoCard(card.id);
      if (delErr && !isSchemaMissingError(delErr)) {
        toast.error(delErr.message);
        ok = false;
      } else if (!delErr && next.length) {
        const { error: insErr } = await inserirEmpresasDoCard(card.id, next);
        if (insErr) {
          toast.error(insErr.message);
          ok = false;
        }
      }
    } else {
      const updated = await persistCard({ empresa_id: primary });
      if (!updated) ok = false;
    }

    if (ok && (card.empresa_id || null) !== primary) {
      // Garante coluna legado alinhada mesmo com trigger
      await persistCard({ empresa_id: primary });
    }

    setSaving(false);
    if (!ok) {
      setSelectedEmpresaIds(
        empresaIdsProp?.length
          ? empresaIdsProp
          : card.empresa_id
            ? [card.empresa_id]
            : [],
      );
      setEmpresaId(card.empresa_id || "__none__");
      return;
    }
    onEmpresasMetaChanged?.(card.id, next);
  };

  const toggleEmpresaDetail = (empresaIdValue: string) => {
    const has = selectedEmpresaIds.includes(empresaIdValue);
    const next = has
      ? selectedEmpresaIds.filter((id) => id !== empresaIdValue)
      : [...selectedEmpresaIds, empresaIdValue];
    void saveEmpresas(next);
  };

  const startEditDesc = () => {
    const shown = mentionsToDisplay(descricao);
    setDescSaved(false);
    void resignKanbanImagesInHtml(shown).then((html) => {
      setDescDraft(html);
      setEditingDesc(true);
    });
  };

  const cancelEditDesc = () => {
    if (descTimerRef.current) {
      clearTimeout(descTimerRef.current);
      descTimerRef.current = null;
    }
    setDescDraft(mentionsToDisplay(descricao));
    setEditingDesc(false);
    setDescSaved(false);
  };

  const persistDescription = async (opts?: { closeEditor?: boolean }) => {
    const descricaoAntes = descricao || "";
    const descricaoNova = mentionsForStorage(descDraft, teamMembers).trim();
    const empty =
      !descricaoNova ||
      descricaoNova === "<p></p>" ||
      descricaoNova === "<p><br></p>" ||
      descricaoNova === "<p><br/></p>";
    const payload = empty ? null : descricaoNova;
    if (kanbanRichHtmlEquivalent(payload || "", descricaoAntes || "")) {
      if (opts?.closeEditor) setEditingDesc(false);
      return;
    }
    if (descBusyRef.current) return;
    descBusyRef.current = true;
    setSaving(true);
    const updated = await persistCard({
      descricao: payload,
    });
    setSaving(false);
    descBusyRef.current = false;
    if (!updated) return;
    setDescricao(payload || "");
    setDescSaved(true);
    // Autosave: não mexe no draft nem fecha o editor (usuário continua digitando).
    if (opts?.closeEditor) {
      setDescDraft(mentionsToDisplay(payload || ""));
      setEditingDesc(false);
    }
    void notifyMentions({
      text: payload || "",
      previousText: descricaoAntes,
      actorId: currentUserId,
      cardId: card.id,
      boardId: card.board_id,
      type: "mention_description",
    });
    void ensureMembersFromMentions(payload || "");
  };

  const saveDescription = async () => {
    if (descTimerRef.current) {
      clearTimeout(descTimerRef.current);
      descTimerRef.current = null;
    }
    await persistDescription({ closeEditor: true });
  };

  /** Autosave a cada 30s — não fecha o editor (ver sync effect acima). */
  const DESC_AUTOSAVE_MS = 30_000;

  useEffect(() => {
    if (!open || !editingDesc) return;
    if (descTimerRef.current) clearTimeout(descTimerRef.current);
    descTimerRef.current = setTimeout(() => {
      descTimerRef.current = null;
      void persistDescription({ closeEditor: false });
    }, DESC_AUTOSAVE_MS);
    return () => {
      if (descTimerRef.current) {
        clearTimeout(descTimerRef.current);
        descTimerRef.current = null;
      }
    };
    // persistDescription fecha sobre o descDraft atual
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [descDraft, editingDesc, open]);

  const toggleMember = async (profileId: string) => {
    const existing = members.find((m) => m.profile_id === profileId);
    if (existing) {
      const { error } = await removerMembroDoCard(existing.id);
      if (error) return toast.error(error.message);
      const next = members.filter((m) => m.id !== existing.id);
      setMembers(next);
      onMembersMetaChanged(card.id, next);
    } else {
      const tm = teamMembers.find((t) => t.profile_id === profileId);
      const { data, error } = await inserirMembroDoCard(card.id, profileId);
      if (error) return toast.error(error.message);
      const row: CardMemberRow = {
        ...data,
        profile: tm
          ? {
              id: tm.profile_id,
              nome: tm.nome,
              email: tm.email,
              avatar_url: tm.avatar_url,
            }
          : null,
      };
      const next = [...members, row];
      setMembers(next);
      onMembersMetaChanged(card.id, next);
      void notifyCardMemberAdded({
        actorId: currentUserId,
        recipientId: profileId,
        cardId: card.id,
        boardId: card.board_id,
        cardTitulo: card.titulo,
      });
    }
  };

  /** Só aviso — não adiciona em card_members. Destinatário decide se entra. */
  const shareWithPerson = async (profileId: string) => {
    if (profileId === currentUserId) {
      toast.message("Não é possível compartilhar consigo mesmo.");
      return;
    }
    if (sharedThisSession.includes(profileId)) {
      toast.message("Já compartilhado com esta pessoa nesta sessão.");
      return;
    }
    const ok = await notifyCardShared({
      actorId: currentUserId,
      recipientId: profileId,
      cardId: card.id,
      boardId: card.board_id,
      cardTitulo: card.titulo,
    });
    if (!ok) return;
    setSharedThisSession((prev) => [...prev, profileId]);
    const person = sharePeople.find((p) => p.profile_id === profileId);
    const label = person?.nome?.trim() || person?.email || "pessoa";
    toast.success(`Cartão compartilhado com ${label}`);
  };

  const copyCardLink = async () => {
    const url = `${window.location.origin}/quadros/board/${card.board_id}?card=${card.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link do cartão copiado");
    } catch {
      toast.error("Não foi possível copiar o link");
    }
  };

  /** @menção também marca a pessoa no cartão (persiste em card_members). */
  const ensureMembersFromMentions = async (text: string) => {
    if (isTableMissing("card_members")) return;
    const ids = extractMentionIds(text).filter((id) => id !== currentUserId);
    if (!ids.length) return;
    const already = new Set(members.map((m) => m.profile_id));
    const toAdd = ids.filter((id) => !already.has(id));
    if (!toAdd.length) return;
    let next = members;
    for (const profileId of toAdd) {
      const tm = teamMembers.find((t) => t.profile_id === profileId) || null;
      let profile = tm
        ? {
            id: tm.profile_id,
            nome: tm.nome,
            email: tm.email,
            avatar_url: tm.avatar_url,
          }
        : null;
      if (!profile) {
        const { data: prof } = await buscarPerfilPorId(profileId);
        if (prof) {
          profile = {
            id: prof.id,
            nome: prof.nome,
            email: prof.email,
            avatar_url: prof.avatar_url,
          };
        }
      }
      const { data, error } = await inserirMembroDoCard(card.id, profileId);
      if (error) {
        // Já membro (race) — ignora
        if (!/duplicate|unique/i.test(error.message || "")) {
          noteQueryError("card_members", error);
        }
        continue;
      }
      const row: CardMemberRow = {
        ...data,
        profile,
      };
      next = [...next, row];
    }
    if (next !== members) {
      setMembers(next);
      onMembersMetaChanged(card.id, next);
    }
  };

  /** Rebuild do SLA da Jaque no mês da conclusão (sem depender da tag INDICADOR). */
  const syncSlaMesDoCard = (anchorIso?: string | null) => {
    const iso =
      anchorIso || card.completed_at || card.due_at || card.start_at || card.created_at;
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) return;
    void rebuildSlaFromQuadros({
      year: d.getFullYear(),
      monthIndex: d.getMonth(),
    }).catch((e) => console.warn("Sync SLA Jaque:", e));
  };

  const toggleLabel = async (labelId: string) => {
    if (!requireSchema("Etiquetas")) return;
    if (labelIds.includes(labelId)) {
      const { error } = await removerLabelDoCard(card.id, labelId);
      if (error) return toast.error(error.message);
      const next = labelIds.filter((id) => id !== labelId);
      setLabelIds(next);
      onLabelsMetaChanged(card.id, next);
    } else {
      const { error } = await adicionarLabelAoCard(card.id, labelId);
      if (error) return toast.error(error.message);
      const next = [...labelIds, labelId];
      setLabelIds(next);
      onLabelsMetaChanged(card.id, next);
    }
  };

  const createLabel = async () => {
    if (!requireSchema("Etiquetas")) return;
    const texto = newLabelNome.trim();
    if (!texto) {
      toast.error("Dê um nome à etiqueta.");
      return;
    }
    const listNames = lists.map((l) => l.nome);
    if (isEtapaLabel(texto, listNames)) {
      toast.message(
        "Etiquetas de etapa (Concluído, Em andamento…) atualizam sozinhas ao mover o cartão.",
      );
      return;
    }
    const nome = [newLabelEmoji.trim(), texto].filter(Boolean).join(" ");
    const { data, error } = await criarLabelDoBoard({
      boardId: card.board_id,
      nome,
      cor: newLabelCor,
    });
    if (error) return toast.error(error.message);
    onLabelsChanged([...boardLabels, data as BoardLabel]);
    setNewLabelNome("");
    setNewLabelEmoji("");
    await toggleLabel(data.id);
  };

  const saveDue = async () => {
    if (!dueDate) {
      await persistCard({ due_at: null });
      toast.success("Prazo removido");
      return;
    }
    const iso = new Date(`${dueDate}T${dueTime || "12:00"}:00`).toISOString();
    await persistCard({ due_at: iso });
    toast.success("Prazo salvo");
    setPanel(null);
  };

  const toggleComplete = async () => {
    // Reabrir: só limpa completed_at (igual markCardReopen no quadro).
    if (card.completed_at) {
      const prevCompleted = card.completed_at;
      await persistCard({ completed_at: null });
      toast.success("Cartão reaberto");
      syncSlaMesDoCard(prevCompleted);
      return;
    }

    // Concluir pelo Prazo = mesmo destino do Concluir da face: lista Concluídos + completed_at.
    // Só gravar completed_at sem mover a lista faz o sync (RPC antiga) zerar no F5.
    const doneList = lists.find((l) => listaKanbanEhConcluida(l.nome));
    if (!doneList) {
      toast.error(
        "Nenhuma etapa de concluído neste quadro. Crie uma lista Concluído/Finalizado.",
      );
      return;
    }

    const now = new Date().toISOString();
    const donePatch = completedAtPatchForListMove({
      listName: doneList.nome,
      currentCompletedAt: card.completed_at,
      now,
    });
    const startAt = card.start_at || now;

    if (card.list_id === doneList.id) {
      const updated = await persistCard({
        ...donePatch,
        start_at: startAt,
      });
      if (updated) {
        toast.success("Cartão concluído");
        syncSlaMesDoCard(now);
      }
      return;
    }

    const { data: listCards } = await buscarUltimaPosicaoNaLista(doneList.id);
    const last = listCards?.[0]?.posicao ?? null;
    const posicao = midPosition(last, null);
    const updated = await persistCard({
      list_id: doneList.id,
      posicao,
      ...(card.archived ? { archived: false } : {}),
      ...donePatch,
      start_at: startAt,
    });
    if (updated) {
      toast.success("Cartão concluído");
      syncSlaMesDoCard(now);
    }
  };

  const moveToList = async (listId: string) => {
    if (listId === card.list_id) return;
    const { data: listCards } = await buscarUltimaPosicaoNaLista(listId);
    const last = listCards?.[0]?.posicao ?? null;
    const posicao = midPosition(last, null);
    const target = lists.find((l) => l.id === listId);
    const donePatch = completedAtPatchForListMove({
      listName: target?.nome,
      currentCompletedAt: card.completed_at,
    });
    const wasDone = Boolean(card.completed_at);
    const updated = await persistCard({
      list_id: listId,
      posicao,
      ...(card.archived ? { archived: false } : {}),
      ...donePatch,
    });
    if (!updated) return;
    toast.success(card.archived ? "Cartão recuperado" : "Cartão movido");
    const nowDone = Boolean(donePatch.completed_at);
    if (nowDone || wasDone) {
      syncSlaMesDoCard(
        typeof donePatch.completed_at === "string"
          ? donePatch.completed_at
          : card.completed_at,
      );
    }
  };

  const setCover = async (color: string | null) => {
    await persistCard({ cover_url: color ? `color:${color}` : null });
    setPanel(null);
  };

  const addChecklist = async () => {
    if (!requireSchema("Checklist")) return;
    const last = checklists.at(-1)?.posicao ?? null;
    const { data, error } = await criarChecklist({
      cardId: card.id,
      titulo: "Checklist",
      posicao: midPosition(last, null),
    });
    if (error) return toast.error(error.message);
    setChecklists((prev) => [...prev, { ...(data as Checklist), items: [] }]);
    setPanel(null);
  };

  const renameChecklist = async (id: string, titulo: string) => {
    const { error } = await renomearChecklist(id, titulo);
    if (error) return toast.error(error.message);
    setChecklists((prev) => prev.map((c) => (c.id === id ? { ...c, titulo } : c)));
  };

  const deleteChecklist = async (id: string) => {
    const { error } = await deletarChecklist(id);
    if (error) return toast.error(error.message);
    setChecklists((prev) => prev.filter((c) => c.id !== id));
  };

  const addChecklistItem = async (checklistId: string) => {
    const raw = (newItemText[checklistId] || "").trim();
    if (!raw) return;
    const titulo = mentionsForStorage(raw, teamMembers).trim();
    if (!titulo) return;
    const cl = checklists.find((c) => c.id === checklistId);
    const last = cl?.items.at(-1)?.posicao ?? null;
    const { data, error } = await criarItemChecklist({
      checklistId,
      titulo,
      posicao: midPosition(last, null),
    });
    if (error) return toast.error(error.message);
    setNewItemText((prev) => ({ ...prev, [checklistId]: "" }));
    setChecklists((prev) =>
      prev.map((c) =>
        c.id === checklistId ? { ...c, items: [...c.items, data as ChecklistItem] } : c
      )
    );
    void notifyMentions({
      // Preview indica origem checklist (reusa tipo mention_comment — sem novo enum).
      text: `checklist: ${titulo}`,
      actorId: currentUserId,
      cardId: card.id,
      boardId: card.board_id,
      type: "mention_comment",
    });
    void ensureMembersFromMentions(titulo);
  };

  const toggleItem = async (checklistId: string, item: ChecklistItem) => {
    const nextDone = !item.concluido;
    const now = new Date().toISOString();
    const patch: Partial<ChecklistItem> & { concluido: boolean } = {
      concluido: nextDone,
    };
    if (nextDone) {
      patch.completed_at = now;
      if (!item.started_at) patch.started_at = now;
    } else {
      patch.completed_at = null;
    }

    const { data, error } = await atualizarItemChecklist(item.id, patch);

    if (error) {
      if (warnTemposSchema(error)) {
        // Fallback: só concluido (schema antigo)
        const { error: e2 } = await atualizarItemChecklistSemSelect(item.id, {
          concluido: nextDone,
        });
        if (e2) return toast.error(e2.message);
        patchChecklistItem(checklistId, item.id, { concluido: nextDone });
        return;
      }
      return toast.error(error.message);
    }
    patchChecklistItem(checklistId, item.id, (data as ChecklistItem) || patch);

    // Ao concluir: avisa o próximo item com responsável (ordem por posição)
    if (nextDone) {
      const cl = checklists.find((c) => c.id === checklistId);
      const ordered = [...(cl?.items || [])].sort(
        (a, b) => (a.posicao ?? 0) - (b.posicao ?? 0),
      );
      const idx = ordered.findIndex((it) => it.id === item.id);
      const next = ordered
        .slice(idx + 1)
        .find((it) => !it.concluido && Boolean(it.assignee_id));
      if (next?.assignee_id) {
        void notifyChecklistReady({
          actorId: currentUserId,
          recipientId: next.assignee_id,
          cardId: card.id,
          boardId: card.board_id,
          itemTitulo: next.titulo,
        });
      }
    }
  };

  const startChecklistItem = async (checklistId: string, item: ChecklistItem) => {
    if (item.started_at && !item.concluido) return;
    const now = new Date().toISOString();
    const patch: Partial<ChecklistItem> = { started_at: now };
    // Se ainda não tem responsável, quem inicia assume a tarefa
    if (!item.assignee_id) {
      patch.assignee_id = currentUserId;
    }
    const { data, error } = await atualizarItemChecklist(item.id, patch);
    if (error) {
      if (warnTemposSchema(error)) return;
      return toast.error(error.message);
    }
    patchChecklistItem(checklistId, item.id, (data as ChecklistItem) || patch);
    toast.success(
      patch.assignee_id && !item.assignee_id
        ? "Tarefa iniciada e atribuída a você"
        : "Tarefa iniciada",
    );
  };

  const setItemAssignee = async (
    checklistId: string,
    item: ChecklistItem,
    assigneeId: string | null,
  ) => {
    const { data, error } = await atualizarItemChecklist(item.id, {
      assignee_id: assigneeId,
    });
    if (error) {
      if (warnTemposSchema(error)) return;
      return toast.error(error.message);
    }
    patchChecklistItem(
      checklistId,
      item.id,
      (data as ChecklistItem) || { assignee_id: assigneeId },
    );
    if (assigneeId && assigneeId !== currentUserId) {
      void notifyChecklistAssigned({
        actorId: currentUserId,
        recipientId: assigneeId,
        cardId: card.id,
        boardId: card.board_id,
        itemTitulo: item.titulo,
      });
    }
  };

  const setItemDueAt = async (
    checklistId: string,
    item: ChecklistItem,
    dueAt: string | null,
  ) => {
    const { data, error } = await atualizarItemChecklist(item.id, { due_at: dueAt });
    if (error) {
      if (warnTemposSchema(error)) {
        toast.error(
          "Prazo do item exige o SQL supabase/kanban-checklist-prazo.sql no Coprel.",
        );
        return;
      }
      return toast.error(error.message);
    }
    patchChecklistItem(
      checklistId,
      item.id,
      (data as ChecklistItem) || { due_at: dueAt },
    );
  };

  const assignToMeAndStart = async (checklistId: string, item: ChecklistItem) => {
    if (!item.assignee_id || item.assignee_id !== currentUserId) {
      await setItemAssignee(checklistId, item, currentUserId);
    }
    if (!item.started_at) {
      await startChecklistItem(checklistId, {
        ...item,
        assignee_id: currentUserId,
      });
    }
  };

  const deleteItem = async (checklistId: string, itemId: string) => {
    const { error } = await deletarItemChecklist(itemId);
    if (error) return toast.error(error.message);
    setChecklists((prev) =>
      prev.map((c) =>
        c.id === checklistId ? { ...c, items: c.items.filter((i) => i.id !== itemId) } : c
      )
    );
  };

  /** Edita o texto de um item existente — sem precisar apagar e recriar. */
  const commitItemEdit = async (checklistId: string, item: ChecklistItem) => {
    const titulo = mentionsForStorage(editingItemText, teamMembers).trim();
    setEditingItemId(null);
    if (!titulo || titulo === item.titulo) return;
    const { error } = await atualizarItemChecklistSemSelect(item.id, { titulo });
    if (error) return toast.error(error.message);
    patchChecklistItem(checklistId, item.id, { titulo });
    void notifyMentions({
      text: `checklist: ${titulo}`,
      previousText: item.titulo ? `checklist: ${item.titulo}` : undefined,
      actorId: currentUserId,
      cardId: card.id,
      boardId: card.board_id,
      type: "mention_comment",
    });
    void ensureMembersFromMentions(titulo);
  };

  const addComment = async () => {
    if (!requireSchema("Comentários")) return;
    if (!htmlHasContent(commentHtml)) return;
    const corpo = mentionsForStorage(commentHtml, teamMembers).trim();
    // 1 nível: resposta a uma resposta anexa no mesmo raiz.
    const parentId = replyingTo
      ? replyingTo.parent_id || replyingTo.id
      : null;
    const replyTargetAuthorId = replyingTo?.author_id ?? null;
    const { data, error } = await criarComentario({
      cardId: card.id,
      authorId: currentUserId,
      corpo,
      parentId,
    });
    if (error) {
      if (/parent_id|column .+ does not exist|PGRST204|42703/i.test(error.message || "")) {
        return toast.error(
          "Respostas de comentário exigem o SQL supabase/kanban-comment-replies.sql no Coprel.",
        );
      }
      return toast.error(error.message);
    }
    const created = data as CardComment;
    setComments((prev) => [...prev, created]);
    setCommentHtml("");
    setReplyingTo(null);
    void notifyMentions({
      text: created.corpo,
      actorId: currentUserId,
      cardId: card.id,
      boardId: card.board_id,
      commentId: created.id,
      type: "mention_comment",
    });
    if (parentId && replyTargetAuthorId) {
      void notifyCommentReply({
        actorId: currentUserId,
        recipientId: replyTargetAuthorId,
        cardId: card.id,
        boardId: card.board_id,
        commentId: created.id,
        preview: created.corpo,
      });
    }
    void ensureMembersFromMentions(created.corpo);
  };

  const deleteComment = async (id: string) => {
    const { error } = await deletarComentario(id);
    if (error) return toast.error(error.message);
    setComments((prev) => prev.filter((c) => c.id !== id && c.parent_id !== id));
    setReplyingTo((cur) => (cur?.id === id || cur?.parent_id === id ? null : cur));
  };

  /** Raízes + respostas (1 nível), ordenados por created_at. */
  const commentThreads = useMemo(() => {
    const roots = comments
      .filter((c) => !c.parent_id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const byParent = new Map<string, CardComment[]>();
    for (const c of comments) {
      if (!c.parent_id) continue;
      const arr = byParent.get(c.parent_id) || [];
      arr.push(c);
      byParent.set(c.parent_id, arr);
    }
    for (const arr of byParent.values()) {
      arr.sort((a, b) => a.created_at.localeCompare(b.created_at));
    }
    // Órfãos (pai apagado / SET NULL ainda sem reclassificar) viram raiz no fim.
    const rootIds = new Set(roots.map((r) => r.id));
    const orphans = comments
      .filter((c) => c.parent_id && !rootIds.has(c.parent_id))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { roots: [...roots, ...orphans], byParent };
  }, [comments]);

  const uploadAttachmentRow = async (
    file: File,
  ): Promise<(CardAttachment & { downloadUrl: string | null }) | null> => {
    return uploadAnexoDoCard({
      boardId: card.board_id,
      cardId: card.id,
      file,
      uploadedBy: currentUserId,
    });
  };

  const uploadAttachment = async (file: File) => {
    if (!requireSchema("Anexos")) return;
    setUploading(true);
    try {
      const row = await uploadAttachmentRow(file);
      if (!row) return;
      setAttachments((prev) => [row, ...prev]);
      setPanel(null);
      toast.success("Anexo adicionado");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar anexo";
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const attachFileToComment = async (
    file: File,
  ): Promise<{ nome: string; url: string } | null> => {
    if (!requireSchema("Anexos")) return null;
    try {
      const row = await uploadAttachmentRow(file);
      if (!row?.downloadUrl) {
        toast.error("Não foi possível gerar o link do anexo.");
        return null;
      }
      setAttachments((prev) => [row, ...prev]);
      return { nome: row.nome, url: row.downloadUrl };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar anexo";
      toast.error(msg);
      return null;
    }
  };

  const deleteAttachment = async (att: CardAttachment) => {
    if (att.storage_path) {
      await removerAnexoStorage(att.storage_path);
    }
    const { error } = await deletarAnexoCard(att.id);
    if (error) return toast.error(error.message);
    setAttachments((prev) => prev.filter((a) => a.id !== att.id));
  };

  const archive = async () => {
    const { error } = await arquivarCard(card.id);
    if (error) return toast.error(error.message);
    onCardArchived(card.id);
    onOpenChange(false);
    toast.success("Cartão arquivado");
  };

  const restore = async () => {
    const result = await restoreArchivedCard(card, lists);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    onCardUpdated(result.card);
    toast.success(
      result.movedFromArchivedList
        ? `Recuperado para ${result.listName} — a etapa original foi arquivada.`
        : `Recuperado para ${result.listName}.`,
    );
  };

  const dueBadge = (() => {
    if (!card.due_at) return null;
    const d = parseISO(card.due_at);
    const done = !!card.completed_at;
    const overdue = cardPrazoAtrasado({
      dueAt: card.due_at,
      completedAt: card.completed_at,
      listName: currentList?.nome,
    });
    return (
      <button
        type="button"
        onClick={() => void toggleComplete()}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium",
          done && "bg-emerald-500/15 text-emerald-300",
          overdue && "bg-red-500/15 text-red-300 overdue-badge",
          !done && !overdue && "bg-amber-500/15 text-amber-300"
        )}
      >
        <CalendarIcon className="h-3.5 w-3.5" />
        {format(d, "d MMM", { locale: ptBR })}
        {done ? " · concluído" : overdue ? " · Atrasado" : ""}
      </button>
    );
  })();

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dialogContentRef}
        className="w-[min(96vw,72rem)] max-w-6xl p-0 gap-0 overflow-y-auto max-h-[92vh] [&>button]:z-20"
        onPointerDownOutside={(e) => {
          if (dismissLocked || panel === "dates" || panel === "share") e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (dismissLocked || panel === "dates" || panel === "share") e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (dismissLocked || panel === "dates" || panel === "share") e.preventDefault();
        }}
      >
        {cover && (
          <div className="h-16 w-full shrink-0" style={{ backgroundColor: cover }} />
        )}
        <div className="px-6 pt-5 pb-8">
          <DialogHeader className="space-y-1.5">
            <DialogTitle className="sr-only">Detalhe do cartão</DialogTitle>
            <div className="flex items-start gap-3 pr-8">
              {selectedEmpresaIds.length > 0 ? (
                <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                  {selectedEmpresaIds.slice(0, 3).map((id) => {
                    const emp = findEmpresaById(empresas, id);
                    if (!emp) return null;
                    return (
                      <EmpresaLogo
                        key={id}
                        empresa={emp}
                        className="h-11 w-11 rounded-lg border border-border bg-muted/40 shadow-sm"
                        imgClassName="p-1 max-h-full max-w-full"
                        title={emp.nome_curto || emp.nome}
                      />
                    );
                  })}
                  {selectedEmpresaIds.length > 3 ? (
                    <span className="rounded-md bg-muted px-1.5 py-1 text-xs font-semibold text-muted-foreground">
                      +{selectedEmpresaIds.length - 3}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="min-w-0 flex-1 space-y-1">
                <Input
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  onBlur={() => void saveTitle()}
                  className="border-0 px-0 text-[1.65rem] font-semibold leading-snug shadow-none focus-visible:ring-0"
                />
                <p className="text-base text-muted-foreground">
                  na lista{" "}
                  <span className="font-medium text-foreground">
                    {currentList?.nome || "—"}
                  </span>
                  {card.archived ? " · arquivado" : ""}
                </p>
              </div>
            </div>
            <CriadoPor
              userId={card.created_by}
              createdAt={card.created_at}
              className="text-sm"
            />
            {card.feira_id ? (
              <ChipEventoFluxo feiraId={card.feira_id} />
            ) : null}
            {/* Portal DEV: empresas desligadas (lista vazia) — bloco só aparece se houver empresas. */}
            <div className={cn("mt-2 max-w-xl space-y-1.5", empresas.length === 0 && "hidden")}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Empresas
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className={cn(
                    "rounded-md border px-2.5 py-1.5 text-sm",
                    !selectedEmpresaIds.length
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted",
                  )}
                  onClick={() => void saveEmpresas([])}
                >
                  Sem empresa
                </button>
                {empresas.filter((e) => canScopeEmpresa(e.id)).map((emp) => {
                  const checked = selectedEmpresaIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm",
                        checked
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                      onClick={() => toggleEmpresaDetail(emp.id)}
                    >
                      <Checkbox checked={checked} className="pointer-events-none h-3.5 w-3.5" />
                      <EmpresaLogo
                        empresa={emp}
                        className="h-5 w-5 rounded"
                        imgClassName="p-0.5"
                      />
                      <span className="truncate max-w-[7rem]">
                        {emp.nome_curto || emp.nome}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {card.archived ? (
              <p className="mt-2 rounded-md bg-muted/70 px-2.5 py-1.5 text-[12.5px] text-muted-foreground">
                Este cartão está arquivado. Recupere para ele voltar ao quadro — qualquer pessoa do time pode fazer isso.
              </p>
            ) : null}
          </DialogHeader>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
            <div className="min-w-0 space-y-5">
              {(activeLabels.length > 0 || members.length > 0 || dueBadge) && (
                <div className="flex flex-wrap gap-4">
                  {activeLabels.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Etiquetas
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {activeLabels.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => setPanel("labels")}
                            className="h-8 min-w-[3.25rem] rounded px-2.5 text-sm font-semibold shadow-sm"
                            style={{ backgroundColor: l.cor, color: labelTextColor(l.cor) }}
                          >
                            {l.nome}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {members.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Membros
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {members.map((m) => {
                          const label =
                            m.profile?.nome?.trim() ||
                            m.profile?.email?.split("@")[0] ||
                            "Membro";
                          return (
                            <span
                              key={m.id}
                              className="inline-flex max-w-[14rem] items-center gap-1.5 rounded-full bg-muted py-0.5 pl-0.5 pr-2.5 text-sm font-medium text-foreground"
                              title={m.profile?.email || label}
                            >
                              <Avatar className="h-6 w-6 shrink-0 border border-background">
                                <AvatarImage src={m.profile?.avatar_url || undefined} />
                                <AvatarFallback className="text-[9px] bg-primary text-primary-foreground">
                                  {initials(m.profile?.nome, m.profile?.email)}
                                </AvatarFallback>
                              </Avatar>
                              <span className="truncate">{label}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {dueBadge && (
                    <div>
                      <p className="text-caption font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                        Prazo
                      </p>
                      {dueBadge}
                    </div>
                  )}
                </div>
              )}

              <section>
                <div className="flex items-center gap-2 mb-2">
                  <AlignLeft className="h-5 w-5 text-muted-foreground" />
                  <h3 className="text-base font-semibold">Descrição</h3>
                </div>
                {editingDesc ? (
                    <div className="space-y-2">
                      <Suspense
                        fallback={
                          <div className="flex h-32 items-center justify-center rounded-md border border-border bg-muted/40 text-sm text-muted-foreground">
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Carregando editor…
                          </div>
                        }
                      >
                        <CardRichTextEditor
                          key={`${card.id}-desc-edit`}
                          value={descDraft}
                          onChange={(html) => {
                            setDescSaved(false);
                            setDescDraft(html);
                          }}
                          autoFocus
                          onUploadFile={attachFileToComment}
                          placeholder="Adicione uma descrição… Cole uma imagem com Ctrl+V. Use a barra ou Ctrl+B para negrito. Digite @Nome para mencionar."
                        />
                      </Suspense>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={saving}
                          onClick={() => void saveDescription()}
                        >
                          Salvar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={saving}
                          onClick={cancelEditDesc}
                        >
                          Cancelar
                        </Button>
                        {saving ? (
                          <span className="text-caption uppercase tracking-wide text-amber-700">
                            Salvando…
                          </span>
                        ) : descSaved ? (
                          <span className="text-caption uppercase tracking-wide text-muted-foreground">
                            Salvo
                          </span>
                        ) : null}
                      </div>
                    </div>
                ) : descricao.trim() ? (
                  <div className="space-y-2 rounded-md border border-border/60 bg-muted/30 px-3 py-2.5">
                    <RichTextContent
                      value={descricao}
                      className="[&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 gap-1.5 px-2 text-muted-foreground"
                      onClick={startEditDesc}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startEditDesc}
                    className="min-h-[7.5rem] w-full rounded-md bg-muted/40 px-3 py-3 text-left text-base text-muted-foreground transition-colors hover:bg-muted/70"
                  >
                    Adicione uma descrição… (negrito, títulos, listas — clique para editar)
                  </button>
                )}
              </section>

              {schemaMissing && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-950">
                  Tabelas do Kanban ainda não estão no Supabase. Rode{" "}
                  <code className="font-mono">kanban-card-detail.sql</code> e{" "}
                  <code className="font-mono">kanban-anexos.sql</code> no SQL Editor.
                  Datas, capa, mover e membros já funcionam.
                </div>
              )}

              {loadingExtra ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Carregando…
                </div>
              ) : (
                <>
                  {attachments.length > 0 && (
                    <>
                      {attachments.some((a) => (a.mime_type || "").startsWith("audio/")) ? (
                        <section className="space-y-2">
                          <div className="flex items-center gap-2">
                            <Play className="h-4 w-4 text-muted-foreground" />
                            <h3 className="text-base font-semibold">Áudio</h3>
                          </div>
                          <ul className="space-y-2">
                            {attachments
                              .filter((a) => (a.mime_type || "").startsWith("audio/"))
                              .map((att) => {
                                const src = att.downloadUrl || att.url || "";
                                return (
                                  <li
                                    key={att.id}
                                    className="rounded-md border border-border bg-muted/30 px-2.5 py-2 space-y-1.5"
                                  >
                                    {src ? (
                                      <audio
                                        controls
                                        preload="metadata"
                                        src={src}
                                        className="w-full h-9"
                                      />
                                    ) : (
                                      <p className="text-xs text-muted-foreground">
                                        Áudio indisponível
                                      </p>
                                    )}
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="truncate text-muted-foreground">
                                        {att.nome}
                                      </span>
                                      <div className="flex items-center gap-2 shrink-0">
                                        {src ? (
                                          <a
                                            href={src}
                                            download={att.nome}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 text-primary hover:underline"
                                          >
                                            <Download className="h-3 w-3" />
                                            Baixar
                                          </a>
                                        ) : null}
                                        <button
                                          type="button"
                                          className="text-muted-foreground hover:text-destructive"
                                          onClick={() => void deleteAttachment(att)}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </li>
                                );
                              })}
                          </ul>
                        </section>
                      ) : null}

                      {attachments.some((a) => !(a.mime_type || "").startsWith("audio/")) ? (
                        <section className="space-y-2">
                          <div className="flex items-center gap-2">
                            <Paperclip className="h-4 w-4 text-muted-foreground" />
                            <h3 className="text-base font-semibold">Anexos</h3>
                          </div>
                          <ul className="space-y-1.5">
                            {attachments
                              .filter((a) => !(a.mime_type || "").startsWith("audio/"))
                              .map((att) => (
                                <li
                                  key={att.id}
                                  className="flex items-center gap-2 rounded-md bg-muted/40 px-2.5 py-2 text-sm"
                                >
                                  <Paperclip className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <a
                                    href={att.downloadUrl || att.url || "#"}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex-1 truncate text-primary hover:underline"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      openKanbanAttachment({
                                        href: att.downloadUrl || att.url,
                                        storagePath: att.storage_path,
                                      });
                                    }}
                                  >
                                    {att.nome}
                                  </a>
                                  <button
                                    type="button"
                                    className="text-muted-foreground hover:text-destructive"
                                    onClick={() => void deleteAttachment(att)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </li>
                              ))}
                          </ul>
                        </section>
                      ) : null}
                    </>
                  )}

                  {checklists.map((cl) => {
                    const done = cl.items.filter((i) => i.concluido).length;
                    const total = cl.items.length;
                    const pct = total ? Math.round((done / total) * 100) : 0;
                    const sorted = [...cl.items].sort((a, b) => a.posicao - b.posicao);
                    return (
                      <section key={cl.id} className="space-y-2">
                        <div className="flex items-center gap-2">
                          <CheckSquare className="h-5 w-5 shrink-0 text-muted-foreground" />
                          <Input
                            value={cl.titulo}
                            onChange={(e) =>
                              setChecklists((prev) =>
                                prev.map((c) =>
                                  c.id === cl.id ? { ...c, titulo: e.target.value } : c
                                )
                              )
                            }
                            onBlur={(e) => void renameChecklist(cl.id, e.target.value)}
                            className="h-9 border-0 px-0 text-base font-semibold shadow-none focus-visible:ring-0"
                          />
                          <Button
                            aria-label="Excluir"
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            onClick={() => void deleteChecklist(cl.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 pl-6">
                          <span className="text-caption tabular-nums text-muted-foreground w-8">
                            {pct}%
                          </span>
                          <Progress value={pct} className="h-1.5 flex-1" />
                        </div>
                        {temposSchemaMissing && (
                          <p className="pl-6 text-caption text-amber-700">
                            Tempos/responsável exigem o SQL kanban-checklist-tempos.sql
                          </p>
                        )}
                        <ul className="space-y-2 pl-1">
                          {sorted.map((item, idx) => {
                            const assignee = teamMembers.find(
                              (m) => m.profile_id === item.assignee_id,
                            );
                            const prev = idx > 0 ? sorted[idx - 1] : null;
                            const util =
                              item.started_at && item.completed_at
                                ? minutosUteis(item.started_at, item.completed_at)
                                : item.started_at && !item.concluido
                                  ? minutosUteis(item.started_at, new Date())
                                  : null;
                            const handoff =
                              prev?.completed_at && item.started_at
                                ? minutosUteis(prev.completed_at, item.started_at)
                                : null;
                            return (
                              <li
                                key={item.id}
                                className="group rounded-md border border-transparent px-2 py-1.5 hover:border-border hover:bg-muted/40"
                              >
                                <div className="flex items-start gap-2">
                                  <Checkbox
                                    checked={item.concluido}
                                    onCheckedChange={() => void toggleItem(cl.id, item)}
                                    className="mt-0.5"
                                  />
                                  <div className="min-w-0 flex-1 space-y-1.5">
                                    {editingItemId === item.id ? (
                                      <MentionTextarea
                                        autoFocus
                                        rows={1}
                                        value={editingItemText}
                                        onChange={setEditingItemText}
                                        people={teamMembers}
                                        onBlur={() => void commitItemEdit(cl.id, item)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            void commitItemEdit(cl.id, item);
                                          } else if (e.key === "Escape") {
                                            e.preventDefault();
                                            setEditingItemId(null);
                                          }
                                        }}
                                        className="min-h-7 py-1 text-sm px-1.5 -ml-1.5"
                                        placeholder="Item · use @ para mencionar"
                                      />
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingItemId(item.id);
                                          setEditingItemText(mentionsToDisplay(item.titulo));
                                        }}
                                        title="Clique para editar · @ para mencionar"
                                        className={cn(
                                          "block w-full text-left text-sm rounded px-1.5 -ml-1.5 py-0.5 hover:bg-muted/70 transition-colors",
                                          item.concluido && "line-through text-muted-foreground",
                                        )}
                                      >
                                        {mentionsToDisplay(item.titulo)}
                                      </button>
                                    )}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Popover
                                        open={assigneePopoverItemId === item.id}
                                        onOpenChange={(o) => {
                                          rememberDialogScroll();
                                          setAssigneePopoverItemId(o ? item.id : null);
                                          restoreDialogScroll();
                                        }}
                                      >
                                        <PopoverTrigger asChild>
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-7 gap-1.5 px-2 text-caption max-w-[11rem]"
                                            onPointerDown={rememberDialogScroll}
                                          >
                                            {assignee ? (
                                              <>
                                                <Avatar className="h-4 w-4">
                                                  <AvatarImage
                                                    src={assignee.avatar_url || undefined}
                                                  />
                                                  <AvatarFallback className="text-[7px]">
                                                    {initials(assignee.nome, assignee.email)}
                                                  </AvatarFallback>
                                                </Avatar>
                                                <span className="truncate">
                                                  {assignee.nome || assignee.email}
                                                </span>
                                              </>
                                            ) : (
                                              <span className="text-muted-foreground">
                                                @ responsável
                                              </span>
                                            )}
                                          </Button>
                                        </PopoverTrigger>
                                        <PopoverContent
                                          className="w-72 p-2"
                                          align="start"
                                          container={dialogContentRef.current}
                                          onOpenAutoFocus={(e) => {
                                            e.preventDefault();
                                            restoreDialogScroll();
                                          }}
                                          onCloseAutoFocus={(e) => {
                                            e.preventDefault();
                                            restoreDialogScroll();
                                          }}
                                        >
                                          <PeoplePicker
                                            people={teamMembers}
                                            value={item.assignee_id}
                                            allowClear
                                            placeholder="Pesquisar @nome ou e-mail…"
                                            closeOnSelect
                                            maxHeightClass="max-h-72"
                                            onClose={() => {
                                              rememberDialogScroll();
                                              setAssigneePopoverItemId(null);
                                              restoreDialogScroll();
                                            }}
                                            onSelect={(profileId) => {
                                              void setItemAssignee(cl.id, item, profileId);
                                              restoreDialogScroll();
                                            }}
                                          />
                                        </PopoverContent>
                                      </Popover>
                                      <Input
                                        type="date"
                                        className="h-7 w-[8.5rem] text-caption px-1"
                                        value={
                                          dueDraft?.itemId === item.id
                                            ? dueDraft.value
                                            : item.due_at
                                              ? item.due_at.slice(0, 10)
                                              : ""
                                        }
                                        disabled={item.concluido}
                                        title="Prazo de entrega (independente do cronômetro Iniciar)"
                                        onFocus={() => {
                                          setDueDraft({
                                            itemId: item.id,
                                            value: item.due_at
                                              ? item.due_at.slice(0, 10)
                                              : "",
                                          });
                                        }}
                                        onChange={(e) => {
                                          setDueDraft({
                                            itemId: item.id,
                                            value: e.target.value,
                                          });
                                        }}
                                        onBlur={(e) => {
                                          const draft = e.target.value;
                                          setDueDraft(null);
                                          const prev = item.due_at
                                            ? item.due_at.slice(0, 10)
                                            : "";
                                          if (draft === prev) return;
                                          void setItemDueAt(
                                            cl.id,
                                            item,
                                            draft ? `${draft}T23:59:59` : null,
                                          );
                                        }}
                                      />
                                      {itemChecklistAtrasado(item) && (
                                        <Badge
                                          variant="destructive"
                                          className="h-5 px-1.5 text-[9px]"
                                        >
                                          Atrasado
                                        </Badge>
                                      )}
                                      {!item.concluido && !item.started_at && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="secondary"
                                          className="h-7 gap-1 px-2 text-caption"
                                          onClick={() => void startChecklistItem(cl.id, item)}
                                        >
                                          <Play className="h-3 w-3" />
                                          Iniciar
                                        </Button>
                                      )}
                                      {!item.concluido &&
                                        item.assignee_id !== currentUserId && (
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 px-2 text-caption"
                                            onClick={() =>
                                              void assignToMeAndStart(cl.id, item)
                                            }
                                          >
                                            Pegar pra mim
                                          </Button>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-micro text-muted-foreground">
                                      {item.due_at && (
                                        <span
                                          className={cn(
                                            "inline-flex items-center gap-0.5",
                                            itemChecklistAtrasado(item) &&
                                              "font-medium text-destructive",
                                          )}
                                        >
                                          <CalendarIcon className="h-2.5 w-2.5" />
                                          Prazo{" "}
                                          {format(parseISO(item.due_at), "d MMM", {
                                            locale: ptBR,
                                          })}
                                        </span>
                                      )}
                                      {item.started_at && (
                                        <span className="inline-flex items-center gap-0.5">
                                          <Play className="h-2.5 w-2.5" />
                                          {format(parseISO(item.started_at), "d MMM HH:mm", {
                                            locale: ptBR,
                                          })}
                                        </span>
                                      )}
                                      {item.completed_at && (
                                        <span className="inline-flex items-center gap-0.5">
                                          <Check className="h-2.5 w-2.5" />
                                          {format(parseISO(item.completed_at), "d MMM HH:mm", {
                                            locale: ptBR,
                                          })}
                                        </span>
                                      )}
                                      {util != null && (
                                        <span className="inline-flex items-center gap-0.5 font-medium text-foreground/80">
                                          <Clock className="h-2.5 w-2.5" />
                                          {formatarMinutosUteis(util)}
                                          {!item.concluido ? " (em curso)" : ""}
                                        </span>
                                      )}
                                      {handoff != null && handoff > 0 && (
                                        <span title="Tempo útil entre o item anterior e o início deste">
                                          Espera: {formatarMinutosUteis(handoff)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                                    onClick={() => void deleteItem(cl.id, item.id)}
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                        <form
                          className="flex gap-2 pl-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void addChecklistItem(cl.id);
                          }}
                        >
                          <MentionTextarea
                            rows={1}
                            value={newItemText[cl.id] || ""}
                            onChange={(v) =>
                              setNewItemText((prev) => ({
                                ...prev,
                                [cl.id]: v,
                              }))
                            }
                            people={teamMembers}
                            placeholder="Adicionar item · @ para mencionar"
                            className="min-h-8 py-1.5 text-sm"
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void addChecklistItem(cl.id);
                              }
                            }}
                          />
                          <Button type="submit" size="sm" variant="secondary" className="h-8 shrink-0">
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </form>
                      </section>
                    );
                  })}

                </>
              )}

              {saving && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Salvando…
                </p>
              )}
            </div>

            <aside className="min-w-0 space-y-5">
              <section className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-3.5">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-muted-foreground" />
                  <h3 className="text-base font-semibold">Comentários</h3>
                </div>
                {replyingTo ? (
                  <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-xs">
                    <Reply className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      Respondendo a{" "}
                      <span className="font-semibold text-foreground">
                        {replyingTo.author?.nome || "Usuário"}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                      onClick={() => setReplyingTo(null)}
                      aria-label="Cancelar resposta"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
                <Suspense
                  fallback={
                    <div className="flex h-24 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Carregando editor…
                    </div>
                  }
                >
                  <CommentRichTextEditor
                    value={commentHtml}
                    onChange={setCommentHtml}
                    people={teamMembers}
                    placeholder={
                      replyingTo
                        ? "Escreva sua resposta… (@ para mencionar, Ctrl+V cola imagem)"
                        : "Escreva um comentário… (@ para mencionar, Ctrl+V cola imagem)"
                    }
                    onAttach={attachFileToComment}
                    className="text-base"
                  />
                </Suspense>
                <Button
                  type="button"
                  size="sm"
                  disabled={!htmlHasContent(commentHtml) || uploading}
                  onClick={() => void addComment()}
                >
                  {replyingTo ? "Responder" : "Comentar"}
                </Button>
                <ul className="space-y-3">
                  {commentThreads.roots.map((c) => {
                    const replies = commentThreads.byParent.get(c.id) || [];
                    return (
                      <li key={c.id} className="space-y-2">
                        <div className="flex gap-2.5">
                          <Avatar className="h-8 w-8 shrink-0">
                            <AvatarImage src={c.author?.avatar_url || undefined} />
                            <AvatarFallback className="text-micro">
                              {initials(c.author?.nome)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="truncate text-base font-semibold">
                                {c.author?.nome || "Usuário"}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {format(parseISO(c.created_at), "d MMM yyyy · HH:mm", {
                                  locale: ptBR,
                                })}
                              </span>
                              <div className="ml-auto flex items-center gap-2">
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"
                                  onClick={() => setReplyingTo(c)}
                                >
                                  <Reply className="h-3 w-3" />
                                  Responder
                                </button>
                                {c.author_id === currentUserId && (
                                  <button
                                    type="button"
                                    className="text-caption text-muted-foreground hover:text-destructive"
                                    onClick={() => void deleteComment(c.id)}
                                  >
                                    Excluir
                                  </button>
                                )}
                              </div>
                            </div>
                            <RichTextContent
                              value={c.corpo}
                              className="mt-0.5 rounded-md bg-muted/40 px-2.5 py-2"
                            />
                          </div>
                        </div>
                        {replies.length > 0 ? (
                          <ul className="ml-6 space-y-2 border-l border-border/60 pl-3">
                            {replies.map((r) => (
                              <li key={r.id} className="flex gap-2.5">
                                <Avatar className="h-7 w-7 shrink-0">
                                  <AvatarImage
                                    src={r.author?.avatar_url || undefined}
                                  />
                                  <AvatarFallback className="text-micro">
                                    {initials(r.author?.nome)}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                    <span className="truncate text-sm font-semibold">
                                      {r.author?.nome || "Usuário"}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      {format(
                                        parseISO(r.created_at),
                                        "d MMM yyyy · HH:mm",
                                        { locale: ptBR },
                                      )}
                                    </span>
                                    <div className="ml-auto flex items-center gap-2">
                                      <button
                                        type="button"
                                        className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"
                                        onClick={() => setReplyingTo(r)}
                                      >
                                        <Reply className="h-3 w-3" />
                                        Responder
                                      </button>
                                      {r.author_id === currentUserId && (
                                        <button
                                          type="button"
                                          className="text-caption text-muted-foreground hover:text-destructive"
                                          onClick={() => void deleteComment(r.id)}
                                        >
                                          Excluir
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <RichTextContent
                                    value={r.corpo}
                                    className="mt-0.5 rounded-md bg-muted/40 px-2.5 py-1.5 text-sm"
                                  />
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>

              <div className="space-y-1.5">
                <p className="px-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Adicionar ao cartão
                </p>
                <Popover
                  open={panel === "members"}
                  onOpenChange={(o) => setPanel(o && !loadingExtra ? "members" : null)}
                >
                  <PopoverTrigger asChild>
                    <ActionBtn
                      icon={Users}
                      label="Membros"
                      active={panel === "members"}
                      disabled={loadingExtra}
                    />
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-80 p-3 max-h-[min(70vh,28rem)] overflow-y-auto"
                    align="start"
                    side="left"
                    sideOffset={8}
                    container={dialogContentRef.current}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold">Membros do cartão</p>
                      <button type="button" onClick={() => setPanel(null)}>
                        <X className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </div>
                    {teamMembers.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-2">
                        Nenhum utilizador aprovado encontrado para adicionar.
                      </p>
                    ) : (
                      <PeoplePicker
                        people={teamMembers}
                        selectedIds={members.map((m) => m.profile_id)}
                        placeholder="Pesquisar @nome ou e-mail…"
                        closeOnSelect
                        maxHeightClass="max-h-72"
                        onClose={() => setPanel(null)}
                        onToggle={(profileId) => void toggleMember(profileId)}
                      />
                    )}
                  </PopoverContent>
                </Popover>

                <ActionBtn
                  icon={Share2}
                  label="Compartilhar"
                  active={panel === "share"}
                  disabled={loadingExtra}
                  onClick={() => setPanel(panel === "share" ? null : "share")}
                />

                <Popover
                  open={panel === "labels"}
                  onOpenChange={(o) => setPanel(o && !loadingExtra ? "labels" : null)}
                >
                  <PopoverTrigger asChild>
                    <ActionBtn
                      icon={Tag}
                      label="Etiquetas"
                      active={panel === "labels"}
                      disabled={loadingExtra}
                    />
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-80 p-3 max-h-[min(70vh,28rem)] overflow-y-auto"
                    align="start"
                    side="left"
                    sideOffset={8}
                    container={dialogContentRef.current}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold">Etiquetas</p>
                      <button type="button" onClick={() => setPanel(null)}>
                        <X className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </div>
                    {currentList ? (
                      <div className="mb-2 rounded-md bg-muted/50 px-2 py-1.5">
                        <p className="text-micro font-semibold uppercase tracking-wide text-muted-foreground">
                          Etapa
                        </p>
                        <p className="text-[12.5px] font-medium text-foreground">
                          {currentList.nome}
                          <span className="ml-1 font-normal text-muted-foreground">
                            · atualiza sozinha ao mover
                          </span>
                        </p>
                      </div>
                    ) : null}
                    <div className="space-y-1.5">
                      {outrasLabels.map((l) => {
                        const on = labelIds.includes(l.id);
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => void toggleLabel(l.id)}
                            className="w-full flex items-center gap-2 rounded-md overflow-hidden"
                          >
                            <span
                              className="flex-1 h-8 rounded px-2 flex items-center text-xs font-semibold"
                              style={{ backgroundColor: l.cor, color: labelTextColor(l.cor) }}
                            >
                              {l.nome}
                            </span>
                            {on && <Check className="h-4 w-4 text-primary shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 pt-2 border-t border-border space-y-1.5">
                      <p className="text-micro font-semibold uppercase tracking-wide text-muted-foreground">
                        Nova etiqueta
                      </p>
                      <div className="flex items-center gap-1.5">
                        <EmojiPickerField
                          value={newLabelEmoji}
                          onChange={setNewLabelEmoji}
                          size="sm"
                          clearable
                          container={dialogContentRef.current}
                        />
                        <Input
                          value={newLabelNome}
                          onChange={(e) => setNewLabelNome(e.target.value)}
                          placeholder="Nome (ex.: Prioridade)"
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {["✅", "🔥", "⭐", "📌", "🎨", "📝", "📣", "⚠️", "💡", "🚀"].map((e) => (
                          <button
                            key={e}
                            type="button"
                            className={cn(
                              "h-7 w-7 rounded text-sm hover:bg-muted",
                              newLabelEmoji === e && "ring-2 ring-primary bg-muted",
                            )}
                            onClick={() => setNewLabelEmoji(e)}
                            title="Atalho de emoji"
                          >
                            {e}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {COVER_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={cn(
                              "h-5 w-5 rounded",
                              newLabelCor === c && "ring-2 ring-offset-1 ring-primary",
                            )}
                            style={{ backgroundColor: c }}
                            onClick={() => setNewLabelCor(c)}
                          />
                        ))}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full h-8"
                        onClick={() => void createLabel()}
                      >
                        Criar
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                <ActionBtn
                  icon={CheckSquare}
                  label="Checklist"
                  active={panel === "checklist"}
                  disabled={loadingExtra}
                  onClick={() => void addChecklist()}
                />

                <ActionBtn
                  icon={CalendarIcon}
                  label="Datas"
                  active={panel === "dates"}
                  onClick={() => setPanel(panel === "dates" ? null : "dates")}
                />

                <Popover
                  open={panel === "attachments"}
                  onOpenChange={(o) => setPanel(o && !loadingExtra ? "attachments" : null)}
                >
                  <PopoverTrigger asChild>
                    <ActionBtn
                      icon={Paperclip}
                      label="Anexos"
                      active={panel === "attachments"}
                      disabled={loadingExtra}
                    />
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-80 p-3"
                    align="start"
                    side="left"
                    sideOffset={8}
                    container={dialogContentRef.current}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold">Anexos</p>
                      <button type="button" onClick={() => setPanel(null)}>
                        <X className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </div>
                    <label className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border px-3 py-4 text-xs text-muted-foreground cursor-pointer hover:bg-muted/40">
                      {uploading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Paperclip className="h-4 w-4" />
                      )}
                      {uploading ? "Enviando…" : "Escolher arquivo"}
                      <input
                        type="file"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadAttachment(file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </PopoverContent>
                </Popover>

                <Popover
                  open={panel === "cover"}
                  onOpenChange={(o) => setPanel(o ? "cover" : null)}
                >
                  <PopoverTrigger asChild>
                    <ActionBtn icon={ImageIcon} label="Capa" active={panel === "cover"} />
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-80 p-3"
                    align="start"
                    side="left"
                    sideOffset={8}
                    container={dialogContentRef.current}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold">Capa</p>
                      <button type="button" onClick={() => setPanel(null)}>
                        <X className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {COVER_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={cn(
                            "h-8 rounded",
                            cover === c && "ring-2 ring-offset-1 ring-primary",
                          )}
                          style={{ backgroundColor: c }}
                          onClick={() => void setCover(c)}
                        />
                      ))}
                    </div>
                    {cover && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="mt-2 w-full"
                        onClick={() => void setCover(null)}
                      >
                        Remover capa
                      </Button>
                    )}
                  </PopoverContent>
                </Popover>
              </div>

              <div className="space-y-1.5">
                <p className="px-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Ações
                </p>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Mover para</Label>
                  <Select
                    disabled={loadingExtra}
                    value={lists.some((l) => l.id === card.list_id) ? card.list_id : undefined}
                    onValueChange={(v) => void moveToList(v)}
                  >
                    <SelectTrigger className="h-9 bg-muted/70 border-0">
                      <SelectValue placeholder="Escolha uma etapa" />
                    </SelectTrigger>
                    <SelectContent>
                      {lists.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {card.archived ? (
                  <ActionBtn
                    icon={ArchiveRestore}
                    label="Recuperar"
                    onClick={() => void restore()}
                  />
                ) : (
                  <ActionBtn icon={Archive} label="Arquivar" onClick={() => void archive()} />
                )}
              </div>
            </aside>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    {/* Compartilhar: dialog centrado — popover dentro do card cortava cliques (overflow). */}
    <Dialog
      open={open && panel === "share"}
      onOpenChange={(next) => {
        if (!next) setPanel(null);
      }}
    >
      <DialogContent className="z-[60] flex max-h-[min(90vh,36rem)] w-[calc(100%-2rem)] max-w-sm flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-4 py-3 pr-12 text-left">
          <DialogTitle className="text-base">Compartilhar cartão</DialogTitle>
          <DialogDescription className="text-[12px] leading-snug">
            Avisa no sino. A pessoa abre o cartão e decide se entra na tarefa ou só olha.
          </DialogDescription>
        </DialogHeader>

        <div className="shrink-0 border-b border-border px-4 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full h-9 gap-1.5 text-xs"
            onClick={() => void copyCardLink()}
          >
            <Link2 className="h-3.5 w-3.5" />
            Copiar link
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {sharePeople.filter((p) => p.profile_id !== currentUserId).length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Ninguém na equipe deste quadro para compartilhar.
            </p>
          ) : (
            <PeoplePicker
              people={sharePeople.filter((p) => p.profile_id !== currentUserId)}
              selectedIds={sharedThisSession}
              placeholder="Pesquisar @nome ou e-mail…"
              closeOnSelect={false}
              maxHeightClass="max-h-[min(50vh,20rem)]"
              onToggle={(profileId) => void shareWithPerson(profileId)}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>

    {/* Datas: dialog centrado — formulário alto; popover cortava os botões. */}
    <Dialog
      open={open && panel === "dates"}
      onOpenChange={(next) => {
        if (!next) setPanel(null);
      }}
    >
      <DialogContent className="z-[60] flex max-h-[min(90vh,40rem)] w-[calc(100%-2rem)] max-w-sm flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-4 py-3 pr-12 text-left">
          <DialogTitle className="text-base">Datas</DialogTitle>
          <DialogDescription className="text-[12px] leading-snug">
            Tempo útil conta só no expediente ({expedienteLabel()}).
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {card.start_at ? (
            <p className="text-[12px] text-muted-foreground">
              Início da demanda:{" "}
              <span className="font-medium text-foreground">
                {format(parseISO(card.start_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
              </span>
            </p>
          ) : (
            <p className="text-[12px] text-muted-foreground">
              Início da demanda: preenchido na criação do card.
            </p>
          )}
          {card.start_at && card.completed_at && (
            <p className="text-caption text-muted-foreground">
              Ciclo útil:{" "}
              <span className="font-medium text-foreground">
                {formatarMinutosUteis(minutosUteis(card.start_at, card.completed_at))}
              </span>
            </p>
          )}
          <div className="h-px bg-border" />
          <div className="space-y-1.5">
            <Label className="text-xs">Data de entrega</Label>
            <Input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Horário</Label>
            <Input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="h-9"
            />
          </div>
        </div>

        <div className="shrink-0 space-y-2 border-t border-border bg-background px-4 py-3">
          <Button
            type="button"
            size="sm"
            className="w-full"
            onClick={() => void saveDue()}
          >
            Salvar prazo
          </Button>
          {card.due_at ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="w-full"
              onClick={() => {
                setDueDate("");
                void persistCard({ due_at: null });
              }}
            >
              Remover prazo
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
