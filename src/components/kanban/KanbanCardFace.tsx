import { memo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, AlignLeft, Calendar as CalendarIcon, CheckSquare, MessageSquare, Paperclip } from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { Tables } from "@/integrations/supabase/types";
import { EmpresaLogo } from "@/components/EmpresaLogo";
import { findEmpresaById, type Empresa } from "@/lib/empresas";
import { isEtapaLabel } from "@/lib/kanban-etiquetas";
import {
  cardPrazoAtrasado,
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

export type KanbanCardFaceProps = {
  card: Card;
  labels: BoardLabel[];
  listName: string;
  listNames: string[];
  meta?: CardMeta;
  fromDemanda?: boolean;
  empresas: Empresa[];
  className?: string;
  /** Clone do overlay: logos estáticos, sem controles. */
  preview?: boolean;
  /** Cartão não bate no filtro ativo. */
  dimmed?: boolean;
  empresaControl?: ReactNode;
  quickActions?: ReactNode;
  titleSlot?: ReactNode;
};

export const KanbanCardFace = memo(function KanbanCardFace({
  card,
  labels,
  listName,
  listNames,
  meta,
  fromDemanda,
  empresas,
  className,
  preview,
  dimmed,
  empresaControl,
  quickActions,
  titleSlot,
}: KanbanCardFaceProps) {
  const cover = coverColor(card.cover_url);
  // Só etiquetas de assunto — etapa (nome da lista) já está na coluna.
  const cardLabels = labels.filter(
    (l) =>
      !!meta?.labelIds.includes(l.id) && !isEtapaLabel(l.nome, listNames),
  );
  const due = card.due_at ? parseISO(card.due_at) : null;
  const dueDone = !!card.completed_at;
  const isDoneList = listaKanbanEhConcluida(listName);
  const dueOverdue = cardPrazoAtrasado({
    dueAt: card.due_at,
    completedAt: card.completed_at,
    listName,
  });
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
  const isDone = dueDone || isDoneList;
  const creatorIsMember =
    !!meta?.creator && meta.members.some((m) => m.profile_id === meta.creator!.id);
  const showCreator = !!meta?.creator && !creatorIsMember;
  const hasDescription = !!(card.descricao && String(card.descricao).replace(/<[^>]+>/g, "").trim());

  return (
    <div
      className={cn(
        "w-full text-left rounded-lg bg-card border border-border/60 overflow-hidden relative shadow-[0_1px_2px_rgba(15,12,40,0.06)] transition-[border-color,opacity]",
        dueOverdue && "overdue-pulse",
        preview && "pointer-events-none",
        dimmed && "opacity-30",
        className,
      )}
      style={{
        borderLeftWidth: empresaCor ? 4 : undefined,
        borderLeftColor: empresaCor || undefined,
      }}
    >
      {cover && <div className="h-8 w-full" style={{ backgroundColor: cover }} />}
      {dueOverdue ? (
        <div className="flex items-center gap-1.5 bg-destructive px-3 py-1 text-caption font-semibold text-destructive-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Atrasado
          {due ? ` · ${format(due, "d MMM", { locale: ptBR })}` : ""}
        </div>
      ) : null}

      {quickActions}

      <div className="p-3 space-y-2">
        {cardLabels.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {cardLabels.map((l) => (
              <span
                key={l.id}
                className="inline-flex max-w-full items-center rounded px-1.5 py-0.5 text-micro font-semibold leading-tight"
                style={{ backgroundColor: l.cor, color: labelTextColor(l.cor) }}
                title={l.nome}
              >
                <span className="truncate">{l.nome}</span>
              </span>
            ))}
          </div>
        )}
        {titleSlot ?? (
          <p
            className={cn(
              "text-sm font-semibold leading-snug",
              isDone ? "text-muted-foreground line-through" : "text-foreground",
            )}
          >
            {card.titulo}
          </p>
        )}
        {fromDemanda ? (
          <span className="inline-flex items-center rounded px-1.5 py-0.5 text-micro font-bold uppercase tracking-wide bg-destructive/15 text-destructive">
            Demanda
          </span>
        ) : null}
        {card.feira_id ? (
          <Link
            to={`/fluxo-eventos/${card.feira_id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex w-fit items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-micro font-semibold text-foreground hover:bg-muted"
          >
            Evento
          </Link>
        ) : null}

        <div className="flex flex-wrap items-center gap-1.5">
          {due && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-micro font-medium",
                dueDone && "bg-success/10 text-success",
                dueOverdue && "bg-destructive text-destructive-foreground",
                !dueDone && !dueOverdue && "bg-muted text-muted-foreground",
              )}
            >
              <CalendarIcon className="h-3 w-3" />
              {dueOverdue
                ? `Atrasado · ${format(due, "d MMM", { locale: ptBR })}`
                : format(due, "d MMM", { locale: ptBR })}
            </span>
          )}
          {hasDescription ? (
            <span className="inline-flex items-center rounded px-1.5 py-0.5 text-micro font-medium bg-muted text-muted-foreground" title="Tem descrição">
              <AlignLeft className="h-3 w-3" />
            </span>
          ) : null}
          {(meta?.checklistTotal || 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-micro font-medium bg-muted text-muted-foreground">
              <CheckSquare className="h-3 w-3" />
              {meta!.checklistDone}/{meta!.checklistTotal}
            </span>
          )}
          {(meta?.commentCount || 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-micro font-medium bg-muted text-muted-foreground">
              <MessageSquare className="h-3 w-3" />
              {meta!.commentCount}
            </span>
          )}
          {(meta?.attachmentCount || 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-micro font-medium bg-muted text-muted-foreground">
              <Paperclip className="h-3 w-3" />
              {meta!.attachmentCount}
            </span>
          )}
          {showCreator ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-coprel-navy/10 pl-0.5 pr-2 py-0.5 text-micro font-medium text-coprel-navy ml-auto max-w-[9.5rem]"
              title={`Solicitante: ${meta!.creator!.nome || meta!.creator!.email || ""}`}
            >
              <Avatar className="h-5 w-5 shrink-0 ring-1 ring-coprel-lime/60">
                <AvatarImage src={meta!.creator!.avatar_url || undefined} />
                <AvatarFallback className="text-[8px] bg-coprel-navy text-white">
                  {initials(meta!.creator!.nome, meta!.creator!.email)}
                </AvatarFallback>
              </Avatar>
              <span className="truncate">
                {meta!.creator!.nome?.split(" ")[0] ||
                  meta!.creator!.email?.split("@")[0] ||
                  "Solic."}
              </span>
            </span>
          ) : null}
          {(meta?.members.length || 0) === 1 && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full bg-muted pl-0.5 pr-2 py-0.5 text-micro font-medium text-foreground max-w-[9.5rem]",
                !showCreator && "ml-auto",
              )}
            >
              <Avatar className="h-5 w-5 shrink-0">
                <AvatarImage src={meta!.members[0].profile?.avatar_url || undefined} />
                <AvatarFallback className="text-[8px] bg-gray-700 text-white">
                  {initials(meta!.members[0].profile?.nome, meta!.members[0].profile?.email)}
                </AvatarFallback>
              </Avatar>
              <span className="truncate">
                {meta!.members[0].profile?.nome?.split(" ")[0] ||
                  meta!.members[0].profile?.email?.split("@")[0]}
              </span>
            </span>
          )}
          {(meta?.members.length || 0) > 1 && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-1 max-w-full",
                !showCreator && "ml-auto",
              )}
            >
              {meta!.members.slice(0, 3).map((m) => {
                const first =
                  m.profile?.nome?.split(" ")[0] ||
                  m.profile?.email?.split("@")[0] ||
                  "?";
                return (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-0.5 rounded-full bg-muted pl-0.5 pr-1.5 py-0.5 text-micro font-medium text-foreground max-w-[5.5rem]"
                    title={m.profile?.nome || m.profile?.email || first}
                  >
                    <Avatar className="h-5 w-5 shrink-0 border border-card">
                      <AvatarImage src={m.profile?.avatar_url || undefined} />
                      <AvatarFallback className="text-[8px] bg-gray-700 text-white">
                        {initials(m.profile?.nome, m.profile?.email)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate">{first}</span>
                  </span>
                );
              })}
              {meta!.members.length > 3 ? (
                <span className="text-micro text-muted-foreground font-medium">
                  +{meta!.members.length - 3}
                </span>
              ) : null}
            </div>
          )}
          {empresaControl ? (
            <span className="ml-auto shrink-0" onClick={(e) => e.stopPropagation()}>
              {empresaControl}
            </span>
          ) : selectedEmpresas.length > 0 ? (
            <span className="flex -space-x-1.5 items-center ml-auto shrink-0">
              {selectedEmpresas.slice(0, 3).map((e) => (
                <EmpresaLogo
                  key={e.id}
                  empresa={e}
                  className="h-5 w-5 rounded border border-card bg-white"
                  imgClassName="p-0.5"
                  tone="onLight"
                />
              ))}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
});
