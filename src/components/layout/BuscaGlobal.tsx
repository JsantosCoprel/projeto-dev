import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookMarked, BookOpenText, Boxes, CalendarClock, FolderKanban, Lightbulb, ListOrdered, Scale, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { htmlToPlainPreview } from "@/lib/rich-text";

type Resultado = { id: string; grupo: string; titulo: string; detalhe?: string; link: string };

const GRUPOS: { nome: string; icone: typeof Search }[] = [
  { nome: "Projetos", icone: ListOrdered },
  { nome: "Ideias", icone: Lightbulb },
  { nome: "Cartões", icone: FolderKanban },
  { nome: "Conteúdo", icone: BookOpenText },
  { nome: "Decisões", icone: Scale },
  { nome: "Sistemas", icone: Boxes },
  { nome: "Padrões", icone: BookMarked },
  { nome: "Ritos", icone: CalendarClock },
];

async function indice(): Promise<Resultado[]> {
  const sel = (t: string, c: string) => supabase.from(t).select(c);
  const [pr, id, ca, au, de, si, pa, ri] = await Promise.all([
    sel("projetos", "id, titulo, codigo, descricao"),
    sel("ideias", "id, titulo, problema, status, autor_id"),
    sel("cards", "id, titulo, board_id, archived, descricao"),
    sel("aulas", "id, titulo, descricao, tags"),
    sel("decisoes", "id, titulo, numero, decisao"),
    sel("sistemas", "id, nome, sigla, descricao, tecnologias"),
    sel("padroes", "id, titulo, categoria, conteudo"),
    sel("ritos", "id, titulo, tipo, ata"),
  ]);
  const txt = (h: string | null | undefined) => htmlToPlainPreview(h || "").slice(0, 200);
  const r: Resultado[] = [];
  for (const x of (pr.data ?? []) as any[]) r.push({ id: x.id, grupo: "Projetos", titulo: `${x.codigo ? `${x.codigo} · ` : ""}${x.titulo}`, detalhe: txt(x.descricao), link: `/projetos/${x.id}` });
  for (const x of (id.data ?? []) as any[]) if (x.status !== "rascunho") r.push({ id: x.id, grupo: "Ideias", titulo: x.titulo, detalhe: x.problema, link: `/ideias/${x.id}` });
  for (const x of (ca.data ?? []) as any[]) if (!x.archived) r.push({ id: x.id, grupo: "Cartões", titulo: x.titulo, detalhe: txt(x.descricao), link: `/quadros/board/${x.board_id}?card=${x.id}` });
  for (const x of (au.data ?? []) as any[]) r.push({ id: x.id, grupo: "Conteúdo", titulo: x.titulo, detalhe: `${(x.tags ?? []).join(" ")} ${txt(x.descricao)}`, link: `/conteudo/aula/${x.id}` });
  for (const x of (de.data ?? []) as any[]) r.push({ id: x.id, grupo: "Decisões", titulo: `ADR-${String(x.numero).padStart(3, "0")} · ${x.titulo}`, detalhe: x.decisao, link: `/decisoes/${x.id}` });
  for (const x of (si.data ?? []) as any[]) r.push({ id: x.id, grupo: "Sistemas", titulo: `${x.sigla ? `${x.sigla} · ` : ""}${x.nome}`, detalhe: `${(x.tecnologias ?? []).join(" ")} ${x.descricao ?? ""}`, link: `/sistemas/${x.id}` });
  for (const x of (pa.data ?? []) as any[]) r.push({ id: x.id, grupo: "Padrões", titulo: x.titulo, detalhe: `${x.categoria} ${txt(x.conteudo)}`, link: `/padroes/${x.id}` });
  for (const x of (ri.data ?? []) as any[]) r.push({ id: x.id, grupo: "Ritos", titulo: x.titulo, detalhe: txt(x.ata), link: `/ritos/${x.id}` });
  return r;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function BuscaGlobal() {
  const [open, setOpen] = useState(false);
  const [termo, setTermo] = useState("");
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["busca-global"], queryFn: indice, enabled: open, staleTime: 0 });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const achados = useMemo(() => {
    const t = norm(termo.trim());
    if (!t) return [];
    const palavras = t.split(/\s+/);
    return (q.data ?? [])
      .filter((r) => {
        const alvo = norm(`${r.titulo} ${r.detalhe ?? ""}`);
        return palavras.every((p) => alvo.includes(p));
      })
      .slice(0, 60);
  }, [q.data, termo]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-gray-800 bg-gray-900/40 px-3 text-sm text-gray-500 transition-colors hover:border-gray-700 hover:text-gray-300"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left">Buscar em tudo…</span>
        <kbd className="rounded border border-gray-700 px-1.5 text-[10px]">Ctrl K</kbd>
      </button>
      <CommandDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setTermo("");
        }}
        shouldFilter={false}
      >
        <CommandInput value={termo} onValueChange={setTermo} placeholder="Projetos, ideias, cartões, decisões, sistemas, padrões…" />
        <CommandList>
          {termo.trim() && <CommandEmpty>Nada encontrado.</CommandEmpty>}
          {!termo.trim() && <p className="px-4 py-6 text-center text-sm text-muted-foreground">Digite para buscar em todo o portal.</p>}
          {GRUPOS.map((g) => {
            const itens = achados.filter((r) => r.grupo === g.nome);
            if (!itens.length) return null;
            return (
              <CommandGroup key={g.nome} heading={g.nome}>
                {itens.map((r) => (
                  <CommandItem
                    key={`${g.nome}-${r.id}`}
                    value={`${g.nome}-${r.id}`}
                    onSelect={() => {
                      setOpen(false);
                      setTermo("");
                      navigate(r.link);
                    }}
                  >
                    <g.icone className="h-4 w-4 shrink-0 text-gray-500" />
                    <span className="truncate">{r.titulo}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
        </CommandList>
      </CommandDialog>
    </>
  );
}
