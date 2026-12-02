import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { initials, type TeamMemberOption } from "@/lib/kanban-card";
import { applyMentionSelection, findActiveMentionTrigger } from "@/lib/mentions";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** Teclas do caller (Enter/Escape). Não dispara se o menu de @ estiver aberto. */
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  people: TeamMemberOption[];
  placeholder?: string;
  rows?: number;
  className?: string;
  autoFocus?: boolean;
};

function matchPerson(p: TeamMemberOption, q: string) {
  if (!q) return true;
  const raw = q.toLowerCase();
  const nome = (p.nome || "").toLowerCase();
  const email = (p.email || "").toLowerCase();
  return nome.includes(raw) || email.includes(raw) || email.split("@")[0]?.includes(raw);
}

/**
 * Textarea com menção "@pessoa": digitar `@` abre um dropdown de busca; ao
 * escolher, insere `@Nome` (sem UUID) para evitar erros na edição. Na
 * gravação, o caller deve chamar `mentionsForStorage` para persistir o
 * token estável `@[Nome](id)`.
 */
export function MentionTextarea({
  value,
  onChange,
  onBlur,
  onKeyDown,
  people,
  placeholder,
  rows = 3,
  className,
  autoFocus,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [trigger, setTrigger] = useState<{ start: number; query: string } | null>(null);
  const [highlight, setHighlight] = useState(0);

  const matches = useMemo(() => {
    if (!trigger) return [];
    return people.filter((p) => matchPerson(p, trigger.query)).slice(0, 8);
  }, [trigger, people]);

  const closeMenu = () => setTrigger(null);

  const pick = (person: TeamMemberOption) => {
    const el = ref.current;
    if (!trigger || !el) return closeMenu();
    const cursor = el.selectionStart ?? value.length;
    const { text, cursor: nextCursor } = applyMentionSelection(value, trigger, cursor, person);
    onChange(text);
    closeMenu();
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const syncTrigger = (el: HTMLTextAreaElement) => {
    const cursor = el.selectionStart ?? 0;
    const next = findActiveMentionTrigger(el.value, cursor);
    setTrigger(next);
    setHighlight(0);
  };

  return (
    <div className="relative w-full">
      <Textarea
        ref={ref}
        value={value}
        rows={rows}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={cn("w-full", className)}
        onChange={(e) => {
          onChange(e.target.value);
          syncTrigger(e.target);
        }}
        onKeyUp={(e) => syncTrigger(e.currentTarget)}
        onClick={(e) => syncTrigger(e.currentTarget)}
        onBlur={() => {
          // Dá tempo do mousedown no item do dropdown disparar antes de fechar.
          setTimeout(closeMenu, 120);
          onBlur?.();
        }}
        onKeyDown={(e) => {
          if (trigger && matches.length > 0) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlight((h) => (h + 1) % matches.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => (h - 1 + matches.length) % matches.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(matches[highlight]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              closeMenu();
              return;
            }
          }
          onKeyDown?.(e);
        }}
      />
      {trigger && matches.length > 0 && (
        <div
          data-mention-menu
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-md border border-border bg-popover shadow-md"
        >
          <ul className="p-1">
            {matches.map((p, idx) => (
              <li key={p.profile_id}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(p);
                  }}
                  className={cn(
                    "w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
                    idx === highlight ? "bg-muted" : "hover:bg-muted/70",
                  )}
                >
                  <Avatar className="h-6 w-6">
                    <AvatarImage src={p.avatar_url || undefined} />
                    <AvatarFallback className="text-[9px]">
                      {initials(p.nome, p.email)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate">{p.nome || p.email}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
