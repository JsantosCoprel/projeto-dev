import { useMemo, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  Check,
  ChevronDown,
  Filter,
  Keyboard,
  MoreHorizontal,
  Search,
  Tag,
  User,
} from "lucide-react";
import {
  BOARD_BACKGROUNDS,
  initials,
  type BoardLabel,
} from "@/lib/kanban-card";
import { normalizeEtiquetaNome } from "@/lib/kanban-etiquetas";
import type { BoardDueFilter, BoardUrlFilters } from "@/lib/board-url-filters";
import { boardFiltersActive } from "@/lib/board-url-filters";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { QUADROS_ESCOLHER_PATH } from "@/lib/team-prefs";
import { cn } from "@/lib/utils";

/** Uma entrada por nome normalizado (evita chips duplicados no filtro). */
type LabelOption = {
  key: string;
  nome: string;
  cor: string;
  ids: string[];
};

export type BoardToolbarProps = {
  lightBoard: boolean;
  boardNome: string;
  teamNome?: string | null;
  boards: { id: string; nome: string }[];
  currentBoardId: string;
  onSelectBoard: (id: string) => void;
  teamMembers: {
    id: string;
    nome: string | null;
    email: string | null;
    avatar_url: string | null;
  }[];
  filters: BoardUrlFilters;
  labels: BoardLabel[];
  shownCount: number;
  totalCount: number;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  filterOpen: boolean;
  onFilterOpenChange: (o: boolean) => void;
  onChangeFilters: (next: BoardUrlFilters) => void;
  onClearFilters: () => void;
  archivedCount: number;
  onOpenArchived: () => void;
  onOpenShortcuts: () => void;
  labelsShowText: boolean;
  onToggleLabelsShowText: () => void;
  boardBackground: string | null | undefined;
  onSetCover: (id: string) => void;
  filtroEmpresaAtivo: boolean;
  /** When true means filter off / show all. */
  onToggleTodasEmpresas: () => void;
  /** Optional slot; if not provided, just a menu item that calls onToggleTodasEmpresas. */
  empresasPopover?: ReactNode;
};

export function BoardToolbar({
  lightBoard,
  boardNome,
  teamNome,
  boards,
  currentBoardId,
  onSelectBoard,
  teamMembers,
  filters,
  labels,
  shownCount,
  totalCount,
  searchInputRef,
  filterOpen,
  onFilterOpenChange,
  onChangeFilters,
  onClearFilters,
  archivedCount,
  onOpenArchived,
  onOpenShortcuts,
  labelsShowText,
  onToggleLabelsShowText,
  boardBackground,
  onSetCover,
  filtroEmpresaAtivo,
  onToggleTodasEmpresas,
  empresasPopover,
}: BoardToolbarProps) {
  const chromeBtn = lightBoard
    ? "text-foreground hover:bg-black/5 hover:text-foreground"
    : "text-white hover:bg-white/10 hover:text-white";
  const chromeMuted = lightBoard ? "text-muted-foreground" : "text-white/70";

  const filtersActive = boardFiltersActive(filters);
  const filterBadgeActive = !!(
    filters.person ||
    filters.due ||
    filters.labelIds.length
  );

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

  const toggleLabelOption = (opt: LabelOption) => {
    const on = opt.ids.some((id) => filters.labelIds.includes(id));
    if (on) {
      onChangeFilters({
        ...filters,
        labelIds: filters.labelIds.filter((id) => !opt.ids.includes(id)),
      });
    } else {
      const next = new Set(filters.labelIds);
      for (const id of opt.ids) next.add(id);
      onChangeFilters({ ...filters, labelIds: [...next] });
    }
  };

  const visibleMembers = teamMembers.slice(0, 4);
  const extraMembers = Math.max(0, teamMembers.length - 4);

  return (
    <div
      className={cn(
        "flex h-[52px] shrink-0 items-center gap-2 px-3",
        !lightBoard && "bg-black/20",
      )}
    >
      <Button
        aria-label="Copiar link"
        asChild
        variant="ghost"
        size="icon"
        className={cn(chromeBtn, "h-[34px] w-[34px] rounded-[9px]")}
      >
        <Link to={QUADROS_ESCOLHER_PATH} aria-label="Voltar aos quadros">
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title={teamNome || undefined}
            className={cn(
              "inline-flex max-w-[min(280px,40vw)] items-center gap-1 rounded-[9px] px-2 py-1 text-left outline-none",
              chromeBtn,
            )}
          >
            <span
              className="truncate font-bold leading-tight"
              style={{ fontSize: 17 }}
            >
              {boardNome}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-80" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-72 w-56 overflow-y-auto">
          {boards.map((b) => {
            const selected = b.id === currentBoardId;
            return (
              <DropdownMenuItem
                key={b.id}
                className="gap-2"
                onClick={() => {
                  if (!selected) onSelectBoard(b.id);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{b.nome}</span>
                {selected ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                ) : null}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="flex-1" />

      {teamMembers.length > 0 ? (
        <div
          className="hidden min-[900px]:flex items-center -space-x-1.5"
          aria-label="Membros do time"
        >
          {visibleMembers.map((m) => (
            <Avatar
              key={m.id}
              className="h-7 w-7 border-2 border-background"
              title={m.nome || m.email || undefined}
            >
              <AvatarImage src={m.avatar_url || undefined} alt="" />
              <AvatarFallback
                className={cn(
                  "text-[9px] font-semibold",
                  lightBoard
                    ? "bg-primary text-primary-foreground"
                    : "bg-white/25 text-white",
                )}
              >
                {initials(m.nome, m.email)}
              </AvatarFallback>
            </Avatar>
          ))}
          {extraMembers > 0 ? (
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border-2 border-background text-micro font-semibold tabular-nums",
                lightBoard ? "bg-muted text-foreground" : "bg-white/20 text-white",
              )}
              title={`+${extraMembers} membros`}
            >
              +{extraMembers}
            </span>
          ) : null}
        </div>
      ) : null}

      <label className="relative shrink-0">
        <Search
          className={cn(
            "pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
            chromeMuted,
          )}
        />
        <input
          ref={searchInputRef}
          type="search"
          value={filters.q}
          onChange={(e) => onChangeFilters({ ...filters, q: e.target.value })}
          placeholder="Buscar…"
          aria-label="Buscar cartões"
          className={cn(
            "h-[34px] w-[150px] max-[900px]:w-[110px] rounded-[9px] border pl-8 pr-8 text-sm transition-[width] duration-200 focus:w-[260px] focus:outline-none",
            lightBoard
              ? "border-border/60 bg-white/80 text-foreground placeholder:text-muted-foreground focus:border-border"
              : "border-white/15 bg-white/10 text-white placeholder:text-white/50 focus:border-white/30",
          )}
        />
        <kbd
          className={cn(
            "pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border px-1 text-micro",
            lightBoard
              ? "border-border bg-muted text-muted-foreground"
              : "border-white/20 bg-white/10 text-white/60",
          )}
        >
          /
        </kbd>
      </label>

      <Popover open={filterOpen} onOpenChange={onFilterOpenChange}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={filterOpen}
            aria-label="Filtros"
            className={cn(
              chromeBtn,
              "relative h-[34px] gap-1.5 rounded-[9px] px-2.5",
              filterBadgeActive &&
                (lightBoard ? "bg-black/5" : "bg-white/15"),
            )}
          >
            <Filter className="h-4 w-4" />
            <span className="hidden sm:inline text-sm font-semibold">Filtro</span>
            {filterBadgeActive ? (
              <span
                className={cn(
                  "absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full",
                  lightBoard ? "bg-primary" : "bg-coprel-lime",
                )}
                aria-hidden
              />
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-3 p-3">
          <div className="space-y-1.5">
            <label className="text-caption font-semibold uppercase tracking-wide text-muted-foreground">
              Pessoa
            </label>
            <select
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground"
              aria-label="Pessoa"
              value={filters.person}
              onChange={(e) =>
                onChangeFilters({ ...filters, person: e.target.value })
              }
            >
              <option value="">Qualquer pessoa</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome || m.email || m.id}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-caption font-semibold uppercase tracking-wide text-muted-foreground">
              Prazo
            </label>
            <select
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground"
              aria-label="Prazo"
              value={filters.due}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  due: e.target.value as BoardDueFilter,
                })
              }
            >
              <option value="">Qualquer prazo</option>
              <option value="late">Atrasados</option>
              <option value="week">Esta semana</option>
              <option value="none">Sem data</option>
            </select>
          </div>

          {labelOptions.length > 0 ? (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                <Tag className="h-3 w-3" />
                Etiquetas
              </p>
              <div className="flex flex-wrap gap-1.5">
                {labelOptions.map((opt) => {
                  const on = selectedLabelKeys.has(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleLabelOption(opt)}
                      className={cn(
                        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-medium transition-opacity",
                        on
                          ? "border-transparent text-white ring-2 ring-primary ring-offset-1"
                          : "border-border bg-muted/40 text-foreground opacity-80 hover:opacity-100",
                      )}
                      style={on ? { backgroundColor: opt.cor } : undefined}
                    >
                      {!on ? (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: opt.cor }}
                        />
                      ) : null}
                      <span className="truncate">{opt.nome}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-full text-xs"
            onClick={onClearFilters}
            disabled={!filtersActive}
          >
            Limpar
          </Button>
        </PopoverContent>
      </Popover>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={filters.apenasMinhas}
        aria-label="Só minhas"
        className={cn(
          chromeBtn,
          "h-[34px] gap-1.5 rounded-[9px] px-2.5",
          filters.apenasMinhas &&
            (lightBoard
              ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
              : "bg-white/25 text-white"),
        )}
        onClick={() =>
          onChangeFilters({
            ...filters,
            apenasMinhas: !filters.apenasMinhas,
          })
        }
      >
        <User className="h-4 w-4" />
        <span className="hidden sm:inline text-sm font-semibold">Minhas</span>
      </Button>

      {filtersActive ? (
        <button
          type="button"
          onClick={onClearFilters}
          className={cn(
            "hidden items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium tabular-nums sm:inline-flex",
            lightBoard
              ? "bg-black/5 text-foreground hover:bg-black/10"
              : "bg-white/15 text-white hover:bg-white/20",
          )}
        >
          <span>
            {shownCount} de {totalCount}
          </span>
          <span className="opacity-60">·</span>
          <span className="underline underline-offset-2">Limpar</span>
        </button>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Mais opções"
            className={cn(chromeBtn, "h-[34px] w-[34px] rounded-[9px]")}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60 p-1.5">
          <DropdownMenuItem onClick={onOpenArchived} className="gap-2">
            <Archive className="h-3.5 w-3.5" />
            <span className="flex-1">Arquivados</span>
            {archivedCount > 0 ? (
              <span className="rounded-full bg-muted px-1.5 py-px text-micro font-semibold tabular-nums text-muted-foreground">
                {archivedCount}
              </span>
            ) : null}
          </DropdownMenuItem>

          {empresasPopover ? (
            empresasPopover
          ) : (
            <DropdownMenuCheckboxItem
              checked={!filtroEmpresaAtivo}
              onCheckedChange={() => onToggleTodasEmpresas()}
            >
              Todas as empresas
            </DropdownMenuCheckboxItem>
          )}

          <DropdownMenuCheckboxItem
            checked={labelsShowText}
            onCheckedChange={() => onToggleLabelsShowText()}
          >
            Texto nas etiquetas
          </DropdownMenuCheckboxItem>

          <DropdownMenuItem onClick={onOpenShortcuts} className="gap-2">
            <Keyboard className="h-3.5 w-3.5" />
            Atalhos
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuLabel className="px-1.5 py-1 text-caption font-medium text-muted-foreground">
            Capa
          </DropdownMenuLabel>
          <div
            className="grid grid-cols-4 gap-1.5 px-1 pb-1"
            role="group"
            aria-label="Capa do quadro"
          >
            {BOARD_BACKGROUNDS.map((bg) => {
              const selected = boardBackground === bg.id || (!boardBackground && bg.id === "light");
              return (
                <button
                  key={bg.id}
                  type="button"
                  title={bg.label}
                  aria-label={bg.label}
                  aria-pressed={selected}
                  onClick={() => onSetCover(bg.id)}
                  className={cn(
                    "h-8 rounded-md border text-[0px]",
                    bg.id === "light" ? "border-border" : "border-transparent",
                    selected && "ring-2 ring-primary ring-offset-1 ring-offset-popover",
                  )}
                  style={{ background: bg.css }}
                >
                  {bg.label}
                </button>
              );
            })}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
