import { memo, type ReactNode } from "react";
import {
  AlignLeft,
  Calendar as CalendarIcon,
  Check,
  MessageSquare,
  Paperclip,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { Tables } from "@/integrations/supabase/types";
import { EmpresaLogo } from "@/components/EmpresaLogo";
import { findEmpresaById, type Empresa } from "@/lib/empresas";
import { isEtapaLabel } from "@/lib/kanban-etiquetas";
import {
  cardPrazoAtrasado,
  cardPrazoHoje,
  coverColor,
  initials,
  labelTextColor,
  listaKanbanEhConcluida,
  type BoardLabel,
} from "@/lib/kanban-card";
import type { CardMeta } from "@/services/kanbanService";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

type Card = Tables<"cards">;

const CHIP =
  "inline-flex h-[22px] items-center gap-1 rounded-[7px] px-2 text-[11px] leading-none font-medium";

export type CardViewProps = {
  card: Card;
  labels: BoardLabel[];
  listName: string;
  listNames: string[];
  meta?: CardMeta;
  /** Catálogo de empresas do board — logos na face do card. */
  empresas?: Empresa[];
  fromDemanda?: boolean;
  labelsShowText?: boolean;
  onToggleLabelsText?: () => void;
  className?: string;
  preview?: boolean;
  dimmed?: boolean;
  draggingPlaceholder?: boolean;
  quickActions?: ReactNode;
  titleSlot?: ReactNode;
  onToggleDone?: () => void;
  userId?: string;
};

function ChecklistRing({ done, total }: { done: number; total: number }) {
  const v = total > 0 ? Math.round((done / total) * 100) : 0;
  const r = 6;
  const c = 2 * Math.PI * r;
  const complete = v >= 100;
  return (
    <span
      className="inline-flex items-center gap-1 text-[11.5px] font-normal tabular-nums text-muted-foreground"
      title={`Checklist ${done}/${total}`}
    >
      <svg viewBox="0 0 16 16" aria-hidden className="h-[14px] w-[14px] -rotate-90">
        <circle
          cx="8"
          cy="8"
          r={r}
          fill="none"
          strokeWidth="2"
          className="stroke-black/[0.09]"
        />
        <circle
          cx="8"
          cy="8"
          r={r}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * v) / 100}
          className={complete ? "stroke-emerald-500" : "stroke-foreground/80"}
        />
      </svg>
      <span>
        {done}/{total}
      </span>
    </span>
  );
}

export const CardView = memo(function CardView({
  card,
  labels,
  listName,
  listNames,
  meta,
  empresas = [],
  fromDemanda,
  labelsShowText = false,
  onToggleLabelsText,
  className,
  preview,
  dimmed,
  draggingPlaceholder,
  quickActions,
  titleSlot,
  onToggleDone,
  userId,
}: CardViewProps) {
  const cover = coverColor(card.cover_url);
  // Só etiquetas de assunto — etapa (nome da lista) já está na coluna.
  const cardLabels = labels.filter(
    (l) =>
      !!meta?.labelIds.includes(l.id) && !isEtapaLabel(l.nome, listNames),
  );
  const selectedEmpresaIds =
    meta?.empresaIds?.length
      ? meta.empresaIds
      : card.empresa_id
        ? [card.empresa_id]
        : [];
  const selectedEmpresas = selectedEmpresaIds
    .map((id) => findEmpresaById(empresas, id))
    .filter((e): e is Empresa => !!e);
  const primaryEmpresa = selectedEmpresas[0] || null;
  const empresaCor =
    primaryEmpresa?.cor_secundaria || primaryEmpresa?.cor_primaria || null;
  const due = card.due_at ? parseISO(card.due_at) : null;
  const dueDone = !!card.completed_at;
  const isDoneList = listaKanbanEhConcluida(listName);
  const isDone = dueDone || isDoneList;
  const dueOverdue = cardPrazoAtrasado({
    dueAt: card.due_at,
    completedAt: card.completed_at,
    listName,
  });
  const dueToday = cardPrazoHoje({
    dueAt: card.due_at,
    completedAt: card.completed_at,
    listName,
  });
  const hasDescription = !!(card.descricao && card.descricao.trim());
  const members = meta?.members || [];
  const showMembers = members.slice(0, 3);
  const extraMembers = Math.max(0, members.length - 3);
  const checklistTotal = meta?.checklistTotal || 0;
  const hasFooterMeta =
    fromDemanda ||
    !!due ||
    hasDescription ||
    checklistTotal > 0 ||
    (meta?.commentCount || 0) > 0 ||
    (meta?.attachmentCount || 0) > 0 ||
    selectedEmpresas.length > 0 ||
    showMembers.length > 0;

  const body = (
    <div
      className={cn(
        "relative w-full rounded-[12px] border border-black/[0.06] bg-card text-left",
        "shadow-[0_1px_2px_rgb(0_0_0/0.05)] transition-[box-shadow,border-color,transform] duration-150",
        "hover:border-black/[0.1] hover:-translate-y-px hover:shadow-[0_4px_12px_-4px_rgb(0_0_0/0.12)]",
        "focus-within:border-primary/40",
        preview &&
          "pointer-events-none -translate-y-0 border-transparent shadow-[0_16px_32px_-12px_rgb(0_0_0/0.28)]",
        dimmed && "opacity-[0.28]",
        className,
      )}
      style={{
        borderLeftWidth: empresaCor ? 4 : undefined,
        borderLeftColor: empresaCor || undefined,
      }}
    >
      {cover ? (
        <div className="h-1.5 w-full rounded-t-[11px]" style={{ backgroundColor: cover }} />
      ) : null}
      {quickActions}
      <div className="flex flex-col gap-2 px-3 py-2.5">
        {cardLabels.length > 0 ? (
          <div
            className="flex flex-wrap gap-1.5"
            onClick={(e) => {
              if (!onToggleLabelsText) return;
              e.stopPropagation();
              onToggleLabelsText();
            }}
            role={onToggleLabelsText ? "button" : undefined}
            title={onToggleLabelsText ? "Alternar texto das etiquetas" : undefined}
          >
            {cardLabels.map((l) => (
              <span
                key={l.id}
                className={cn(
                  "inline-flex max-w-full items-center rounded-[7px] font-medium leading-none",
                  labelsShowText
                    ? "h-[22px] px-2 text-[11px]"
                    : "h-2 min-w-[34px] text-[0px]",
                )}
                style={{
                  backgroundColor: l.cor,
                  color: labelsShowText ? labelTextColor(l.cor) : undefined,
                }}
                title={l.nome}
              >
                {labelsShowText ? <span className="truncate">{l.nome}</span> : null}
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex items-start gap-1.5">
          {onToggleDone ? (
            <button
              type="button"
              className={cn(
                "mt-0.5 flex h-[18px] w-0 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-card text-muted-foreground transition-[width,opacity] opacity-0",
                "group-hover/card:w-[18px] group-hover/card:opacity-100 group-focus-within/card:w-[18px] group-focus-within/card:opacity-100",
                isDone && "w-[18px] opacity-100 border-emerald-600 bg-emerald-600 text-white",
              )}
              title={isDone ? "Reabrir (Espaço)" : "Concluir (Espaço)"}
              aria-pressed={isDone}
              onClick={(e) => {
                e.stopPropagation();
                onToggleDone();
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {isDone ? <Check className="h-3 w-3" /> : null}
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            {titleSlot ?? (
              <p
                className={cn(
                  "text-[14px] font-medium leading-snug tracking-[-0.005em]",
                  isDone ? "text-muted-foreground line-through" : "text-foreground",
                )}
              >
                {card.titulo}
              </p>
            )}
          </div>
        </div>

        {hasFooterMeta ? (
          <>
            <div className="h-px bg-black/[0.06]" />
            <div className="flex min-h-[22px] flex-wrap items-center gap-2">
              {fromDemanda ? (
                <span
                  className={cn(
                    CHIP,
                    "bg-rose-500/15 text-rose-300 uppercase tracking-wide",
                  )}
                >
                  Demanda
                </span>
              ) : null}
              {due ? (
                <span
                  className={cn(
                    CHIP,
                    dueDone && "bg-emerald-500/15 text-emerald-300",
                    dueOverdue && !dueDone && "bg-red-500/80 text-white",
                    dueToday && !dueDone && !dueOverdue && "bg-amber-500/15 text-amber-300",
                    !dueDone &&
                      !dueOverdue &&
                      !dueToday &&
                      "bg-gray-800 text-gray-300",
                  )}
                >
                  <CalendarIcon className="h-3 w-3 shrink-0" strokeWidth={2.25} />
                  {format(due, "d MMM", { locale: ptBR })}
                </span>
              ) : null}
              {hasDescription ? (
                <span className="inline-flex text-muted-foreground" title="Tem descrição">
                  <AlignLeft className="h-3.5 w-3.5" strokeWidth={2.25} />
                </span>
              ) : null}
              {checklistTotal > 0 ? (
                <ChecklistRing done={meta!.checklistDone} total={checklistTotal} />
              ) : null}
              {(meta?.commentCount || 0) > 0 ? (
                <span className="inline-flex items-center gap-0.5 text-[11.5px] font-normal tabular-nums text-muted-foreground">
                  <MessageSquare className="h-3.5 w-3.5" strokeWidth={2.25} />
                  {meta!.commentCount}
                </span>
              ) : null}
              {(meta?.attachmentCount || 0) > 0 ? (
                <span className="inline-flex items-center gap-0.5 text-[11.5px] font-normal tabular-nums text-muted-foreground">
                  <Paperclip className="h-3.5 w-3.5" strokeWidth={2.25} />
                  {meta!.attachmentCount}
                </span>
              ) : null}
              {selectedEmpresas.length > 0 ? (
                <span
                  className={cn(
                    "flex -space-x-1.5 items-center shrink-0",
                    showMembers.length === 0 && "ml-auto",
                  )}
                  title={selectedEmpresas.map((e) => e.nome_curto || e.nome).join(", ")}
                >
                  {selectedEmpresas.slice(0, 3).map((e) => (
                    <EmpresaLogo
                      key={e.id}
                      empresa={e}
                      className="h-5 w-5 rounded-full border-2 border-card bg-white"
                      imgClassName="p-0.5"
                      tone="onLight"
                    />
                  ))}
                  {selectedEmpresas.length > 3 ? (
                    <span className="pl-1.5 text-[10px] font-semibold text-muted-foreground">
                      +{selectedEmpresas.length - 3}
                    </span>
                  ) : null}
                </span>
              ) : null}
              {showMembers.length > 0 ? (
                <div
                  className={cn(
                    "flex items-center",
                    selectedEmpresas.length === 0 && "ml-auto",
                  )}
                >
                  {showMembers.map((m, i) => (
                    <Avatar
                      key={m.id}
                      className={cn(
                        "h-[22px] w-[22px] border-2 border-card",
                        i > 0 && "-ml-1.5",
                        userId && m.profile_id === userId && "ring-1.5 ring-primary",
                      )}
                      title={m.profile?.nome || m.profile?.email || undefined}
                    >
                      <AvatarImage src={m.profile?.avatar_url || undefined} />
                      <AvatarFallback className="text-[9px] font-medium bg-gray-700 text-white">
                        {initials(m.profile?.nome, m.profile?.email)}
                      </AvatarFallback>
                    </Avatar>
                  ))}
                  {extraMembers > 0 ? (
                    <span className="-ml-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-card bg-gray-800 px-1 text-[10px] font-medium text-gray-300">
                      +{extraMembers}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );

  // Placeholder do card arrastado: mesma árvore (logo, MESMA ALTURA), só
  // invisível, com o tracejado sobreposto. Um min-h fixo encolhia a coluna no
  // dragstart e deslocava todos os rects que o dnd-kit acabou de medir.
  if (draggingPlaceholder) {
    return (
      <div className="relative" aria-hidden>
        <div className="invisible">{body}</div>
        <div className="absolute inset-0 rounded-[12px] border border-dashed border-gray-700 bg-white/[0.02]" />
      </div>
    );
  }

  return body;
});
