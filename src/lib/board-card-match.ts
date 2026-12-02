import { endOfWeek, isWithinInterval, parseISO, startOfWeek } from "date-fns";
import type { Tables } from "@/integrations/supabase/types";
import {
  cardPrazoAtrasado,
  listaKanbanEhConcluida,
  type BoardLabel,
} from "@/lib/kanban-card";
import type { BoardUrlFilters } from "@/lib/board-url-filters";
import type { CardMeta } from "@/services/kanbanService";

type Card = Tables<"cards">;

export function cardMatchesBoardFilters(
  card: Card,
  meta: CardMeta | undefined,
  labels: BoardLabel[],
  filters: BoardUrlFilters,
  userId: string | undefined,
  listName?: string | null,
): boolean {
  if (filters.apenasMinhas && userId) {
    const isCreator = card.created_by === userId;
    const isMember = (meta?.members || []).some((m) => m.profile_id === userId);
    if (!isCreator && !isMember) return false;
  }

  if (filters.person) {
    const onCard = (meta?.members || []).some((m) => m.profile_id === filters.person);
    if (!onCard) return false;
  }

  if (filters.q) {
    const q = filters.q.toLowerCase();
    const labelNames = (meta?.labelIds || [])
      .map((id) => labels.find((l) => l.id === id)?.nome || "")
      .join(" ");
    const memberNames = (meta?.members || [])
      .map((m) => `${m.profile?.nome || ""} ${m.profile?.email || ""}`)
      .join(" ");
    const hay = `${card.titulo} ${labelNames} ${memberNames}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }

  if (filters.due === "late") {
    if (
      !cardPrazoAtrasado({
        dueAt: card.due_at,
        completedAt: card.completed_at,
        listName,
      })
    ) {
      return false;
    }
  } else if (filters.due === "week") {
    if (!card.due_at || card.completed_at) return false;
    if (listaKanbanEhConcluida(listName)) return false;
    const due = parseISO(card.due_at);
    const now = new Date();
    const start = startOfWeek(now, { weekStartsOn: 1 });
    const end = endOfWeek(now, { weekStartsOn: 1 });
    if (!isWithinInterval(due, { start, end })) return false;
  } else if (filters.due === "none") {
    if (card.due_at) return false;
  }

  for (const lid of filters.labelIds) {
    if (!(meta?.labelIds || []).includes(lid)) return false;
  }

  return true;
}
