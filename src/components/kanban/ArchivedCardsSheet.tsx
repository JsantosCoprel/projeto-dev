import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArchiveRestore, Loader2, Search } from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import {
  listarCardsArquivados,
  restoreArchivedCard,
  type Card,
} from "@/services/kanbanService";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type BoardList = Tables<"board_lists">;

export function ArchivedCardsSheet({
  boardId,
  lists,
  open,
  onOpenChange,
  onView,
  onRestored,
}: {
  boardId: string;
  lists: BoardList[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onView: (card: Card) => void;
  onRestored: (card: Card) => void;
}) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["board-archived", boardId],
    enabled: open && !!boardId,
    queryFn: () => listarCardsArquivados(boardId),
  });

  const filtered = useMemo(() => {
    const cards = query.data?.cards || [];
    const term = q.trim().toLowerCase();
    if (!term) return cards;
    return cards.filter((c) => c.titulo.toLowerCase().includes(term));
  }, [query.data, q]);

  const restore = async (card: Card) => {
    setBusyId(card.id);
    const result = await restoreArchivedCard(card, lists);
    setBusyId(null);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    onRestored(result.card);
    void queryClient.invalidateQueries({ queryKey: ["board-archived", boardId] });
    void queryClient.invalidateQueries({ queryKey: ["board-archived-count", boardId] });
    toast.success(
      result.movedFromArchivedList
        ? `Recuperado para ${result.listName} — a etapa original foi arquivada.`
        : `Recuperado para ${result.listName}.`,
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-[26rem]">
        <SheetHeader className="space-y-1 border-b border-border px-5 py-4 pr-12 text-left">
          <SheetTitle className="text-[17px] font-semibold tracking-tight">
            Cartões arquivados
          </SheetTitle>
          <SheetDescription className="text-[12.5px]">
            Qualquer pessoa do quadro pode ver e recuperar.
          </SheetDescription>
        </SheetHeader>

        <div className="border-b border-border px-5 py-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar pelo título…"
              className="h-9 pl-8"
            />
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div className="px-3 py-3">
            {query.isLoading ? (
              <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando…
              </p>
            ) : query.isError ? (
              <p className="px-2 py-8 text-center text-sm text-destructive">
                Não foi possível carregar os arquivados.
              </p>
            ) : filtered.length === 0 ? (
              <p className="px-2 py-8 text-center text-sm text-muted-foreground">
                {q.trim()
                  ? "Nenhum cartão com esse título."
                  : "Nenhum cartão arquivado neste quadro."}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {filtered.map((card) => {
                  const list = query.data?.names[card.list_id];
                  return (
                    <li
                      key={card.id}
                      className="rounded-lg border border-border/80 bg-card px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onView(card)}
                        className="w-full text-left"
                      >
                        <p className="text-body-sm font-medium leading-snug text-foreground">
                          {card.titulo}
                        </p>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          {list
                            ? list.archived
                              ? `${list.nome} · etapa arquivada`
                              : list.nome
                            : "Etapa indisponível"}
                          {" · "}
                          {format(parseISO(card.updated_at), "d MMM yyyy", { locale: ptBR })}
                        </p>
                      </button>
                      <div className="mt-2 flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => onView(card)}
                        >
                          Ver
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 gap-1 px-2 text-xs"
                          disabled={busyId === card.id}
                          onClick={() => void restore(card)}
                        >
                          {busyId === card.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <ArchiveRestore className="h-3 w-3" />
                          )}
                          Recuperar
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
