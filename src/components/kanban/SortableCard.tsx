import { memo, useState, type ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Calendar as CalendarIcon, Loader2, Pencil, User } from "lucide-react";
import { addDays, format, startOfDay } from "date-fns";
import type { Tables } from "@/integrations/supabase/types";
import { type BoardLabel } from "@/lib/kanban-card";
import type { Empresa } from "@/lib/empresas";
import { shouldIgnoreKanbanCardOpen } from "@/lib/board-dnd";
import type { CardMeta } from "@/services/kanbanService";
import { CardView } from "@/components/kanban/CardView";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Card = Tables<"cards">;

export type SortableCardProps = {
  card: Card;
  labels: BoardLabel[];
  listName: string;
  listNames: string[];
  meta?: CardMeta;
  empresas?: Empresa[];
  fromDemanda?: boolean;
  dimmed?: boolean;
  userId?: string;
  labelsShowText?: boolean;
  onToggleLabelsText?: () => void;
  onOpen: (card: Card) => void;
  onToggleDone: (card: Card) => void | Promise<void>;
  onToggleAssignMe: (card: Card) => void | Promise<void>;
  onSetDue: (card: Card, dueAt: string | null) => void | Promise<void>;
  onRenameTitle: (card: Card, titulo: string) => void | Promise<void>;
};

function stopCardOpen(e: React.SyntheticEvent) {
  e.stopPropagation();
}

export const SortableCard = memo(function SortableCard({
  card,
  labels,
  listName,
  listNames,
  meta,
  empresas,
  fromDemanda,
  dimmed,
  userId,
  labelsShowText,
  onToggleLabelsText,
  onOpen,
  onToggleDone,
  onToggleAssignMe,
  onSetDue,
  onRenameTitle,
}: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: "card", card },
  });
  const [dateOpen, setDateOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(card.titulo);
  const [busy, setBusy] = useState<string | null>(null);
  if (
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    (window as unknown as { __KANBAN_PROFILE__?: boolean }).__KANBAN_PROFILE__
  ) {
    console.count("SortableCard#render");
  }

  const isMine = !!(
    userId && (meta?.members || []).some((m) => m.profile_id === userId)
  );
  const isDone = !!card.completed_at;

  const run = async (key: string, fn: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const commitTitle = async () => {
    const next = titleDraft.trim();
    setEditingTitle(false);
    if (!next || next === card.titulo) {
      setTitleDraft(card.titulo);
      return;
    }
    await run("title", () => onRenameTitle(card, next));
  };

  const dueOpts: { label: string; days: number | null }[] = [
    { label: "Hoje", days: 0 },
    { label: "Amanhã", days: 1 },
    { label: "Em 7 dias", days: 7 },
    { label: "Sem data", days: null },
  ];

  const quickActions = (
    <div
      className={cn(
        "absolute top-[5px] right-[5px] z-20 flex gap-0.5 rounded-lg border border-border bg-card p-0.5 shadow-sm",
        "opacity-0 pointer-events-none transition-opacity",
        "group-hover/card:opacity-100 group-hover/card:pointer-events-auto",
        "group-focus-within/card:opacity-100 group-focus-within/card:pointer-events-auto",
      )}
      role="toolbar"
      aria-label="Ações rápidas"
      onPointerDown={stopCardOpen}
      onClick={stopCardOpen}
    >
      <button
        type="button"
        className={cn(
          "rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground",
          isMine && "text-primary",
        )}
        title={isMine ? "Sair do cartão" : "Atribuir a mim"}
        aria-pressed={isMine}
        disabled={busy === "me"}
        onClick={() => void run("me", () => onToggleAssignMe(card))}
      >
        {busy === "me" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <User className="h-3.5 w-3.5" />
        )}
      </button>
      <Popover open={dateOpen} onOpenChange={setDateOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Mudar data"
          >
            <CalendarIcon className="h-3.5 w-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-44 p-1"
          onClick={stopCardOpen}
          onPointerDown={stopCardOpen}
        >
          {dueOpts.map((o) => (
            <button
              key={o.label}
              type="button"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
              onClick={() => {
                setDateOpen(false);
                const dueAt =
                  o.days === null
                    ? null
                    : format(
                        startOfDay(addDays(new Date(), o.days)),
                        "yyyy-MM-dd'T'HH:mm:ssxxx",
                      );
                void run("due", () => onSetDue(card, dueAt));
              }}
            >
              <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
              {o.label}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      <button
        type="button"
        className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        title="Editar título (E)"
        onClick={() => {
          setTitleDraft(card.titulo);
          setEditingTitle(true);
        }}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const titleSlot: ReactNode = editingTitle ? (
    <Textarea
      value={titleDraft}
      rows={2}
      autoFocus
      aria-label="Título do cartão"
      className="min-h-[2.25rem] resize-none text-body-sm font-medium"
      onClick={stopCardOpen}
      onPointerDown={stopCardOpen}
      onChange={(e) => setTitleDraft(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          void commitTitle();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setEditingTitle(false);
          setTitleDraft(card.titulo);
        }
      }}
      onBlur={() => void commitTitle()}
    />
  ) : undefined;

  const tryOpen = () => {
    if (editingTitle) return;
    if (shouldIgnoreKanbanCardOpen()) return;
    onOpen(card);
  };

  return (
    <article
      ref={setNodeRef}
      data-card-id={card.id}
      style={{
        // Translate, não Transform: Transform emite scaleX/scaleY e com cards de
        // alturas diferentes o dnd-kit estica/achata o card durante o sort.
        transform: isDragging ? undefined : CSS.Translate.toString(transform),
        transition: isDragging ? undefined : transition,
        // `none` só é exigido pelo PointerSensor. O quadro usa TouchSensor com
        // delay (long-press), onde o navegador já segura o gesto até o drag
        // começar — e `none` ali tira o scroll vertical da coluna no celular,
        // que é quase toda feita de cards.
        touchAction: "manipulation",
      }}
      {...attributes}
      {...listeners}
      onClick={tryOpen}
      onKeyDown={(e) => {
        if (editingTitle) return;
        if (e.key === "Enter") {
          e.preventDefault();
          tryOpen();
        }
      }}
      className={cn(
        "group/card cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-primary",
        isDragging && "z-0",
      )}
      aria-label={`${card.titulo}${isDone ? " (concluído)" : ""}`}
    >
      <CardView
        card={card}
        labels={labels}
        listName={listName}
        listNames={listNames}
        meta={meta}
        empresas={empresas}
        fromDemanda={fromDemanda}
        dimmed={dimmed}
        labelsShowText={labelsShowText}
        onToggleLabelsText={onToggleLabelsText}
        draggingPlaceholder={isDragging}
        quickActions={isDragging ? undefined : quickActions}
        titleSlot={titleSlot}
        userId={userId}
        onToggleDone={() => void run("done", () => onToggleDone(card))}
      />
    </article>
  );
});
