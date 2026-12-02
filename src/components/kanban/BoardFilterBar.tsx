import { useMemo, useState, type RefObject } from "react";
import { Check, ChevronsUpDown, Search, Tag, User, X } from "lucide-react";
import type { BoardLabel, TeamMemberOption } from "@/lib/kanban-card";
import { normalizeEtiquetaNome } from "@/lib/kanban-etiquetas";
import type { BoardDueFilter, BoardUrlFilters } from "@/lib/board-url-filters";
import { boardFiltersActive } from "@/lib/board-url-filters";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type BoardFilterBarProps = {
  filters: BoardUrlFilters;
  labels: BoardLabel[];
  teamMembers: TeamMemberOption[];
  shownCount: number;
  totalCount: number;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onChange: (next: BoardUrlFilters) => void;
  onClear: () => void;
};

/** Uma entrada por nome normalizado (evita chips duplicados no filtro). */
type LabelOption = {
  key: string;
  nome: string;
  cor: string;
  ids: string[];
};

export function BoardFilterBar({
  filters,
  labels,
  teamMembers,
  shownCount,
  totalCount,
  searchInputRef,
  onChange,
  onClear,
}: BoardFilterBarProps) {
  const active = boardFiltersActive(filters);
  const [labelOpen, setLabelOpen] = useState(false);
  const [labelQ, setLabelQ] = useState("");

  const labelOptions = useMemo(() => {
    const map = new Map<string, LabelOption>();
    for (const l of labels) {
      const key = normalizeEtiquetaNome(l.nome);
      const cur = map.get(key);
      if (cur) {
        cur.ids.push(l.id);
      } else {
        map.set(key, { key, nome: l.nome, cor: l.cor, ids: [l.id] });
      }
    }
    return [...map.values()].sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR"),
    );
  }, [labels]);

  const selectedLabelKeys = useMemo(() => {
    const set = new Set<string>();
    for (const opt of labelOptions) {
      if (opt.ids.some((id) => filters.labelIds.includes(id))) set.add(opt.key);
    }
    return set;
  }, [labelOptions, filters.labelIds]);

  const filteredOptions = useMemo(() => {
    const q = labelQ.trim().toLowerCase();
    if (!q) return labelOptions;
    return labelOptions.filter((o) => o.nome.toLowerCase().includes(q));
  }, [labelOptions, labelQ]);

  const toggleLabelOption = (opt: LabelOption) => {
    const on = opt.ids.some((id) => filters.labelIds.includes(id));
    if (on) {
      onChange({
        ...filters,
        labelIds: filters.labelIds.filter((id) => !opt.ids.includes(id)),
      });
    } else {
      const next = new Set(filters.labelIds);
      for (const id of opt.ids) next.add(id);
      onChange({ ...filters, labelIds: [...next] });
    }
  };

  const clearLabels = () => {
    onChange({ ...filters, labelIds: [] });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="search">
        <label className="relative">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchInputRef}
            type="search"
            value={filters.q}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            placeholder="Buscar cartões"
            aria-label="Buscar cartões"
            className="h-9 w-[230px] max-w-full rounded-lg border border-border bg-card pl-8 pr-10 text-sm text-foreground placeholder:text-muted-foreground"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border bg-muted px-1 text-micro text-muted-foreground">
            /
          </kbd>
        </label>
        <select
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground"
          aria-label="Pessoa"
          value={filters.person}
          onChange={(e) => onChange({ ...filters, person: e.target.value })}
        >
          <option value="">Qualquer pessoa</option>
          {teamMembers.map((m) => (
            <option key={m.profile_id} value={m.profile_id}>
              {m.nome || m.email || m.profile_id}
            </option>
          ))}
        </select>
        <select
          className="h-9 rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground"
          aria-label="Prazo"
          value={filters.due}
          onChange={(e) =>
            onChange({ ...filters, due: e.target.value as BoardDueFilter })
          }
        >
          <option value="">Qualquer prazo</option>
          <option value="late">Atrasados</option>
          <option value="week">Esta semana</option>
          <option value="none">Sem data</option>
        </select>
        <button
          type="button"
          aria-pressed={filters.apenasMinhas}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground",
            filters.apenasMinhas && "bg-primary text-primary-foreground border-transparent",
          )}
          onClick={() =>
            onChange({ ...filters, apenasMinhas: !filters.apenasMinhas })
          }
        >
          <User className="h-3.5 w-3.5" />
          Só minhas
          <kbd className="rounded border border-current/30 px-1 text-micro opacity-80">Q</kbd>
        </button>

        {labelOptions.length > 0 ? (
          <Popover open={labelOpen} onOpenChange={setLabelOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-expanded={labelOpen}
                className={cn(
                  "inline-flex h-9 max-w-[220px] items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground",
                  selectedLabelKeys.size > 0 &&
                    "border-primary/40 bg-primary/5",
                )}
              >
                <Tag className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {selectedLabelKeys.size === 0
                    ? "Etiquetas"
                    : selectedLabelKeys.size === 1
                      ? labelOptions.find((o) => selectedLabelKeys.has(o.key))
                          ?.nome || "1 etiqueta"
                      : `${selectedLabelKeys.size} etiquetas`}
                </span>
                <ChevronsUpDown className="ml-0.5 h-3.5 w-3.5 shrink-0 opacity-60" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-2">
              <div className="relative mb-2">
                <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={labelQ}
                  onChange={(e) => setLabelQ(e.target.value)}
                  placeholder="Buscar etiqueta…"
                  className="h-8 w-full rounded-md border border-border bg-background pl-7 pr-2 text-xs"
                  autoFocus
                />
              </div>
              <div className="max-h-56 overflow-y-auto">
                {filteredOptions.length === 0 ? (
                  <p className="px-2 py-3 text-xs text-muted-foreground">
                    Nenhuma etiqueta
                  </p>
                ) : (
                  filteredOptions.map((opt) => {
                    const on = selectedLabelKeys.has(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={on}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted",
                          on && "bg-muted/80",
                        )}
                        onClick={() => toggleLabelOption(opt)}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: opt.cor }}
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {opt.nome}
                        </span>
                        {on ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
              {selectedLabelKeys.size > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7 w-full text-xs"
                  onClick={clearLabels}
                >
                  <X className="mr-1 h-3 w-3" />
                  Limpar etiquetas
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
        ) : null}
      </div>
      <div className="flex min-h-[22px] flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground" aria-live="polite">
        {active ? (
          <>
            <span>
              Mostrando <b className="tabular-nums text-foreground">{shownCount}</b> de{" "}
              <b className="tabular-nums text-foreground">{totalCount}</b> cartões
            </span>
            <button
              type="button"
              className="font-semibold text-foreground underline underline-offset-2"
              onClick={onClear}
            >
              Limpar filtros
            </button>
          </>
        ) : (
          <span>
            <b className="tabular-nums text-foreground">{totalCount}</b> cartões
          </span>
        )}
      </div>
    </div>
  );
}
