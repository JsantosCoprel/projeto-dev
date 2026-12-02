import { formatDistanceToNow, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { initials } from "@/lib/kanban-card";
import { cn } from "@/lib/utils";

const CORES = ["#1b1464", "#3e63dd", "#30a46c", "#8e4ec6", "#f76b15", "#e5484d", "#0d9488", "#9fbb00"];
export function corDaPessoa(id: string | null | undefined) {
  if (!id) return "#94a3b8";
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
}

export function PessoaAvatar({
  id,
  nome,
  className,
  title,
}: {
  id?: string | null;
  nome?: string | null;
  className?: string;
  title?: string;
}) {
  return (
    <Avatar className={cn("h-7 w-7 text-[11px]", className)} title={title ?? nome ?? undefined}>
      <AvatarFallback className="text-white" style={{ background: corDaPessoa(id) }}>
        {initials(nome)}
      </AvatarFallback>
    </Avatar>
  );
}

export function tempoRelativo(iso: string | null | undefined) {
  if (!iso) return "";
  return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: ptBR });
}

export function dataCurta(iso: string | null | undefined) {
  if (!iso) return "";
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return format(d, "dd/MM/yyyy", { locale: ptBR });
}

export function Tags({ tags, className }: { tags: string[] | null | undefined; className?: string }) {
  if (!tags?.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((t) => (
        <span key={t} className="rounded-full border border-gray-800 bg-gray-900/60 px-2 py-0.5 text-[11px] text-gray-300">
          #{t}
        </span>
      ))}
    </div>
  );
}

/** Campo de tags: Enter ou vírgula adiciona. */
export function TagInput({
  value,
  onChange,
  placeholder = "Digite e tecle Enter",
  normalizar = true,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  /** Tags: minúsculas sem "#". Desligue para nomes de pessoas. */
  normalizar?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft
      .split(",")
      .map((s) => (normalizar ? s.trim().replace(/^#/, "").toLowerCase() : s.trim()))
      .filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add();
    } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1 rounded-md border border-input bg-background px-2 py-1">
      {value.map((t) => (
        <span key={t} className="flex items-center gap-1 rounded-full border border-gray-700 bg-gray-800/60 px-2 py-0.5 text-xs">
          {normalizar ? `#${t}` : t}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remover ${t}`}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={add}
        placeholder={value.length ? "" : placeholder}
        className="h-7 min-w-[8rem] flex-1 border-0 px-1 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
      />
    </div>
  );
}

export function StatusPill({ label, cls, className }: { label: string; cls: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", cls, className)}>
      {label}
    </span>
  );
}

export function Secao({
  titulo,
  acao,
  children,
  className,
}: {
  titulo: React.ReactNode;
  acao?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border border-gray-800/60 bg-gray-900/20 p-5", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium uppercase tracking-[0.12em] text-gray-400">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}
