import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search, Tag } from "lucide-react";
import {
  buscarCardsKanban,
  type CardBuscaResultado,
} from "@/services/kanbanService";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * Busca inteligente de cards (estilo Trello).
 * Atalho `/` e botão no header dos Quadros / board.
 */
export function BuscarCardsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const debounced = useDebouncedValue(q, 250);

  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  const searchQuery = useQuery({
    queryKey: ["kanban-buscar-cards", debounced],
    enabled: open && debounced.trim().length >= 2,
    queryFn: () => buscarCardsKanban(debounced, { limit: 30 }),
    staleTime: 15_000,
  });

  const results = searchQuery.data || [];
  const showHint = debounced.trim().length < 2;
  const loading = searchQuery.isFetching && !showHint;

  const goTo = (card: CardBuscaResultado) => {
    onOpenChange(false);
    navigate(`/quadros/board/${card.board_id}?card=${card.id}`);
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Buscar cards… (título, etiqueta, quadro)"
        value={q}
        onValueChange={setQ}
      />
      <CommandList>
        {showHint ? (
          <CommandEmpty>Digite pelo menos 2 caracteres para buscar.</CommandEmpty>
        ) : loading && results.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Buscando…
          </div>
        ) : (
          <>
            <CommandEmpty>Nenhum card encontrado.</CommandEmpty>
            {results.length > 0 ? (
              <CommandGroup heading="Cards">
                {results.map((card) => (
                  <CommandItem
                    key={card.id}
                    value={`${card.id} ${card.titulo} ${card.board_nome} ${card.list_nome} ${card.label_nomes.join(" ")}`}
                    onSelect={() => goTo(card)}
                    className="items-start gap-2 py-2.5"
                  >
                    <Search className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium leading-snug">{card.titulo}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {card.board_nome} · {card.list_nome}
                      </p>
                      {card.label_nomes.length > 0 ? (
                        <p className="mt-0.5 flex flex-wrap items-center gap-1 text-caption text-muted-foreground">
                          <Tag className="h-3 w-3 shrink-0" />
                          <span className="truncate">{card.label_nomes.join(", ")}</span>
                        </p>
                      ) : null}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}

/** Abre o buscador com `/` quando o foco não está em campo editável. */
export function useBuscarCardsShortcut(onOpen: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (!t) return;
      const tag = t.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        t.isContentEditable ||
        t.closest("[contenteditable='true']") ||
        t.closest("[role='textbox']") ||
        t.closest("[cmdk-input-wrapper]")
      ) {
        return;
      }
      e.preventDefault();
      onOpen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen]);
}
