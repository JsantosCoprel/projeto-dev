import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { initials, type TeamMemberOption } from "@/lib/kanban-card";
import { cn } from "@/lib/utils";

type Props = {
  people: TeamMemberOption[];
  /** ids já seleccionados (ex.: membros do cartão). */
  selectedIds?: string[];
  /** Seleção única (checklist). */
  value?: string | null;
  placeholder?: string;
  emptyLabel?: string;
  /** Fecha o painel / popover depois de escolher. */
  closeOnSelect?: boolean;
  onClose?: () => void;
  onToggle?: (profileId: string) => void;
  onSelect?: (profileId: string | null) => void;
  /** Mostra opção “Sem responsável”. */
  allowClear?: boolean;
  className?: string;
  maxHeightClass?: string;
};

function matchPerson(p: TeamMemberOption, q: string) {
  if (!q) return true;
  const raw = q.replace(/^@+/, "").trim().toLowerCase();
  if (!raw) return true;
  const nome = (p.nome || "").toLowerCase();
  const email = (p.email || "").toLowerCase();
  return nome.includes(raw) || email.includes(raw) || email.split("@")[0]?.includes(raw);
}

/**
 * Lista de pessoas estilo Trello: busca (inclui @nome) e fecha ao seleccionar.
 */
export function PeoplePicker({
  people,
  selectedIds = [],
  value,
  placeholder = "Pesquisar pessoas…",
  emptyLabel = "Ninguém encontrado.",
  closeOnSelect = true,
  onClose,
  onToggle,
  onSelect,
  allowClear = false,
  className,
  maxHeightClass = "max-h-52",
}: Props) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  // Não usar autoFocus nativo: o Popover porta o conteúdo no Dialog scrollável
  // e o foco acontece antes do posicionamento — o browser sobe o scroll ao topo.
  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
  }, []);

  const filtered = useMemo(() => {
    const list = people.filter((p) => matchPerson(p, query));
    return list.slice(0, 40);
  }, [people, query]);

  const pick = (profileId: string | null) => {
    if (closeOnSelect) onClose?.();
    if (profileId === null) {
      onSelect?.(null);
    } else if (onSelect) {
      onSelect(profileId);
    } else if (onToggle) {
      onToggle(profileId);
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="h-8 pl-7 text-sm"
        />
      </div>
      <p className="text-micro text-muted-foreground px-0.5">
        Dica: digite @ ou o nome para filtrar
      </p>
      <ul className={cn("overflow-y-auto space-y-0.5", maxHeightClass)}>
        {allowClear && (
          <li>
            <button
              type="button"
              onClick={() => pick(null)}
              className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
            >
              <span className="flex-1 text-muted-foreground">Sem responsável</span>
              {!value && <Check className="h-4 w-4 text-primary" />}
            </button>
          </li>
        )}
        {filtered.length === 0 ? (
          <li className="px-2 py-3 text-xs text-muted-foreground text-center">{emptyLabel}</li>
        ) : (
          filtered.map((tm) => {
            const on =
              value != null
                ? value === tm.profile_id
                : selectedIds.includes(tm.profile_id);
            return (
              <li key={tm.profile_id}>
                <button
                  type="button"
                  onClick={() => pick(tm.profile_id)}
                  className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted text-left"
                >
                  <Avatar className="h-7 w-7">
                    <AvatarImage src={tm.avatar_url || undefined} />
                    <AvatarFallback className="text-micro">
                      {initials(tm.nome, tm.email)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm truncate">{tm.nome || tm.email}</span>
                    {tm.nome && tm.email && (
                      <span className="block text-micro text-muted-foreground truncate">
                        @{tm.email.split("@")[0]}
                      </span>
                    )}
                  </span>
                  {on ? (
                    <Check className="h-4 w-4 text-primary shrink-0" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  )}
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
