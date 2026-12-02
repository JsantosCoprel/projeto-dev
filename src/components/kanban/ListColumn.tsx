import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Archive,
  Check,
  ChevronsDownUp,
  GripVertical,
  Loader2,
  MoreHorizontal,
  Plus,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { parseCardTitlesFromText } from "@/lib/board-card-titles";
import { listColSortId, listDropId } from "@/lib/board-dnd";
import type { Empresa } from "@/lib/empresas";
import {
  LIST_COLUMN_PALETTE,
  LIST_HEADER_COLORS,
  labelTextColor,
  type BoardLabel,
} from "@/lib/kanban-card";
import type { CardMeta } from "@/services/kanbanService";
import { SortableCard } from "@/components/kanban/SortableCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type Card = Tables<"cards">;

export type DisplayList = {
  id: string;
  nome: string;
  posicao: number;
  personal?: boolean;
  cor?: string | null;
};

export type ListColumnProps = {
  list: DisplayList;
  listNames: string[];
  cards: Card[];
  /** Labels já filtráveis — passa boardLabels estável. */
  labels: BoardLabel[];
  metaByCard: Record<string, CardMeta>;
  empresas?: Empresa[];
  demandaCardIds: Set<string>;
  dimmedCardIds?: Set<string>;
  filtersActive?: boolean;
  creating?: boolean;
  userId?: string;
  composeRequestId?: number;
  collapsed?: boolean;
  labelsShowText?: boolean;
  onToggleCollapse: (listId: string) => void;
  onToggleLabelsText: () => void;
  onCreateCards: (listId: string, titles: string[]) => Promise<number>;
  onOpenCard: (card: Card) => void;
  onRename: (listId: string, nome: string) => void;
  onArchive: (listId: string) => void;
  onConvertPersonal?: (listId: string) => void;
  onSetColor: (listId: string, cor: string | null) => void;
  onSortByDue: (listId: string) => void;
  onToggleDone: (card: Card) => void | Promise<void>;
  onToggleAssignMe: (card: Card) => void | Promise<void>;
  onSetDue: (card: Card, dueAt: string | null) => void | Promise<void>;
  onRenameTitle: (card: Card, titulo: string) => void | Promise<void>;
};

export const ListColumn = memo(function ListColumn({
  list,
  listNames,
  cards,
  labels,
  metaByCard,
  empresas,
  demandaCardIds,
  dimmedCardIds,
  filtersActive,
  creating,
  userId,
  composeRequestId,
  collapsed,
  labelsShowText,
  onToggleCollapse,
  onToggleLabelsText,
  onCreateCards,
  onOpenCard,
  onRename,
  onArchive,
  onConvertPersonal,
  onSetColor,
  onSortByDue,
  onToggleDone,
  onToggleAssignMe,
  onSetDue,
  onRenameTitle,
}: ListColumnProps) {
  const colColor = list.cor || "#8A86B5";
  const {
    setNodeRef: setSortableRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: listColSortId(list.id),
    data: { type: "list", listId: list.id, list },
    disabled: !!list.personal || !!collapsed,
  });
  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: listDropId(list.id),
    data: { type: "list", listId: list.id, list },
    disabled: !!collapsed,
  });
  const [editing, setEditing] = useState(false);
  const [nomeDraft, setNomeDraft] = useState(list.nome);
  const [composing, setComposing] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const composeRef = useRef<HTMLTextAreaElement | null>(null);
  const lastComposeReq = useRef(0);

  const cardIds = useMemo(() => cards.map((c) => c.id), [cards]);

  useEffect(() => {
    setNomeDraft(list.nome);
  }, [list.nome]);

  useEffect(() => {
    if (composing) composeRef.current?.focus();
  }, [composing]);

  useEffect(() => {
    if (!composeRequestId || composeRequestId === lastComposeReq.current) return;
    lastComposeReq.current = composeRequestId;
    if (!collapsed) setComposing(true);
  }, [composeRequestId, collapsed]);

  const commitRename = () => {
    setEditing(false);
    const next = nomeDraft.trim();
    if (!next || next === list.nome) {
      setNomeDraft(list.nome);
      return;
    }
    onRename(list.id, next);
  };

  const submitCompose = async (keepOpen: boolean) => {
    const titles = parseCardTitlesFromText(draftTitle);
    if (!titles.length || creating) return;
    const n = await onCreateCards(list.id, titles);
    if (n > 0) {
      setDraftTitle("");
      if (!keepOpen) setComposing(false);
      if (n > 1) toast.success(`${n} cartões criados`);
      else if (keepOpen) toast.success("Cartão criado", { duration: 1200 });
    }
  };

  const tintStyle = {
    ["--col" as string]: colColor,
    /* Neutro suave + leve tint da cor da coluna (estilo Cue). */
    backgroundColor: `color-mix(in srgb, ${colColor} 8%, hsl(var(--muted) / 0.55) 92%)`,
    borderColor: `color-mix(in srgb, ${colColor} 18%, hsl(var(--border)) 82%)`,
    transform: CSS.Translate.toString(transform),
    transition,
  };

  if (collapsed) {
    return (
      <div
        ref={setSortableRef}
        style={tintStyle}
        className={cn(
          "flex h-full max-h-full w-[46px] shrink-0 cursor-pointer flex-col items-center gap-2 overflow-hidden rounded-[16px] border px-1 py-2 text-foreground",
          list.personal && "border-dashed",
          isDragging && "opacity-60",
        )}
        data-col={list.id}
        onClick={() => onToggleCollapse(list.id)}
        title={`${list.nome} — clique para expandir`}
      >
        <span
          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: colColor }}
        />
        <span className="grid h-[18px] min-w-[18px] place-items-center rounded-[6px] bg-white/[0.06] px-1 text-[11px] font-medium tabular-nums text-muted-foreground">
          {cards.length}
        </span>
        <span
          className="mt-1 max-h-[260px] overflow-hidden text-[12px] font-bold tracking-wide text-foreground"
          style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}
        >
          {list.nome}
        </span>
      </div>
    );
  }

  const colorChoices = [...new Set([...LIST_COLUMN_PALETTE, ...LIST_HEADER_COLORS])];

  return (
    <div
      ref={setSortableRef}
      style={tintStyle}
      className={cn(
        // max-h-full + overflow-hidden: coluna curta pelo conteúdo; longa limitada à viewport com scroll na lista
        "flex h-full max-h-full min-h-0 w-[286px] shrink-0 flex-col overflow-hidden rounded-[16px] border text-foreground transition-colors duration-200",
        list.personal && "border-dashed border-primary/40",
        isOver && "bg-white/[0.03] ring-2 ring-primary/30",
        isDragging && "outline outline-2 outline-dashed outline-primary/40",
      )}
      data-col={list.id}
    >
      <div className="flex shrink-0 items-center gap-1.5 px-2 pb-1 pt-2.5">
        {!list.personal ? (
          <button
            type="button"
            className="shrink-0 cursor-grab touch-none rounded-[7px] p-1.5 text-muted-foreground opacity-50 hover:bg-white/[0.06] hover:opacity-100 active:cursor-grabbing"
            style={{ touchAction: "none" }}
            aria-label={`Arrastar coluna ${list.nome}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        ) : (
          <span className="p-1.5 text-muted-foreground" title="Etapa pessoal">
            <User className="h-4 w-4" />
          </span>
        )}
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: colColor }}
          aria-hidden
        />
        {editing ? (
          <Input
            value={nomeDraft}
            onChange={(e) => setNomeDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") {
                setNomeDraft(list.nome);
                setEditing(false);
              }
            }}
            className="h-8 min-w-0 flex-1 bg-card text-sm font-medium"
            autoFocus
          />
        ) : (
          <h3
            className="m-0 min-w-0 flex-1 cursor-text truncate rounded-[7px] px-1 py-1 text-[13px] font-medium tracking-[-0.005em] hover:bg-white/[0.04]"
            title="Clique para renomear"
            onClick={() => setEditing(true)}
          >
            {list.nome}
          </h3>
        )}
        <span className="grid h-[18px] min-w-[18px] place-items-center rounded-[6px] bg-white/[0.06] px-1 text-[11px] font-medium tabular-nums text-muted-foreground">
          {cards.length}
        </span>
        <button
          type="button"
          className="shrink-0 rounded-[7px] p-1.5 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
          title="Recolher coluna"
          aria-label="Recolher coluna"
          onClick={() => onToggleCollapse(list.id)}
        >
          <ChevronsDownUp className="h-4 w-4" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="shrink-0 rounded-[7px] p-1.5 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
              aria-label="Menu da coluna"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[12rem] p-1.5">
            <DropdownMenuItem onClick={() => setEditing(true)}>Renomear</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onSortByDue(list.id)}>
              Ordenar por prazo
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onToggleCollapse(list.id)}>
              Recolher
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="px-1.5 py-1 text-caption font-medium text-muted-foreground">
              Cor
            </DropdownMenuLabel>
            <div className="grid grid-cols-5 gap-1.5 px-1 pb-1.5" role="group" aria-label="Cor da coluna">
              {colorChoices.slice(0, 10).map((c) => {
                const selected = list.cor === c;
                return (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    aria-label={`Cor ${c}`}
                    aria-pressed={selected}
                    className={cn(
                      "relative h-6 w-6 rounded-md hover:ring-2 hover:ring-ring/40",
                      selected && "ring-2 ring-ring ring-offset-1 ring-offset-popover",
                    )}
                    style={{ backgroundColor: c }}
                    onClick={() => onSetColor(list.id, c)}
                  >
                    {selected ? (
                      <Check
                        className="absolute inset-0 m-auto h-3.5 w-3.5"
                        style={{ color: labelTextColor(c) }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <DropdownMenuSeparator />
            {!list.personal && onConvertPersonal ? (
              <DropdownMenuItem onClick={() => onConvertPersonal(list.id)}>
                <User className="mr-2 h-3.5 w-3.5" />
                Tornar só minha
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => onArchive(list.id)}
            >
              <Archive className="mr-2 h-3.5 w-3.5" />
              {list.personal ? "Remover etapa pessoal" : "Arquivar coluna"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div
        ref={setDroppableRef}
        className="kanban-cards-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-y-contain px-2.5 pb-1"
      >
        <SortableContext items={cardIds} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              labels={labels}
              listName={list.nome}
              listNames={listNames}
              meta={metaByCard[card.id]}
              empresas={empresas}
              fromDemanda={demandaCardIds.has(card.id)}
              dimmed={!!(filtersActive && dimmedCardIds?.has(card.id))}
              userId={userId}
              labelsShowText={labelsShowText}
              onToggleLabelsText={onToggleLabelsText}
              onOpen={onOpenCard}
              onToggleDone={onToggleDone}
              onToggleAssignMe={onToggleAssignMe}
              onSetDue={onSetDue}
              onRenameTitle={onRenameTitle}
            />
          ))}
        </SortableContext>
        {/* Zona de drop para anexar no fim mesmo com a coluna cheia de cards. */}
        <div aria-hidden className="min-h-[40px] shrink-0" />
      </div>

      <div className="mx-2 mb-2 mt-0.5 shrink-0">
        {composing ? (
          <div className="space-y-2 rounded-[10px] border border-primary/40 bg-card p-2">
            <Textarea
              ref={composeRef}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Título… Cole várias linhas para criar vários."
              rows={2}
              className="min-h-[58px] resize-none text-sm"
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (!text.includes("\n")) return;
                e.preventDefault();
                const titles = parseCardTitlesFromText(text);
                if (!titles.length) return;
                void (async () => {
                  const n = await onCreateCards(list.id, titles);
                  if (n > 1) toast.success(`${n} cartões criados`);
                  setDraftTitle("");
                })();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitCompose(true);
                }
                if (e.key === "Escape") {
                  setComposing(false);
                  setDraftTitle("");
                }
              }}
            />
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-8"
                disabled={creating || !draftTitle.trim()}
                onClick={() => void submitCompose(true)}
              >
                {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Adicionar"}
              </Button>
              <button
                type="button"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => {
                  setComposing(false);
                  setDraftTitle("");
                }}
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="ml-auto text-caption text-muted-foreground">
                Enter adiciona · Esc fecha
              </span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            data-a="compose"
            onClick={() => setComposing(true)}
            className="flex w-full items-center gap-1.5 rounded-[10px] px-2 py-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5 opacity-70" />
            Adicionar cartão
          </button>
        )}
      </div>
    </div>
  );
});
