import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookMarked, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { CATEGORIAS_PADRAO, excluirPadrao, listarPadroes, salvarPadrao, type Padrao } from "@/services/conhecimentoService";
import { EmptyState, PageHeader, PageShell } from "@/components/shell";
import { TagInput, Tags, tempoRelativo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CardRichTextEditor } from "@/components/kanban/CardRichTextEditor";
import { RichTextContent } from "@/components/kanban/RichTextContent";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";

/** /padroes e /padroes/:id — lista à esquerda, documento à direita. */
export default function Padroes() {
  const { id } = useParams();
  const { isCoordenador } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["padroes"], queryFn: listarPadroes });
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Partial<Padrao> | null>(null);

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (q.data ?? []).filter((p) => !t || [p.titulo, p.categoria, p.conteudo.replace(/<[^>]+>/g, " "), ...p.tags].join(" ").toLowerCase().includes(t));
  }, [q.data, busca]);
  const categorias = [...new Set([...CATEGORIAS_PADRAO, ...lista.map((p) => p.categoria)])].filter((c) => lista.some((p) => p.categoria === c));
  const atual = (q.data ?? []).find((p) => p.id === id) ?? (!id ? lista[0] : undefined);

  useEffect(() => setEditando(null), [id]);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/padroes")}
          icon={<BookMarked />}
          title="Padrões do time"
          description="Como fazemos as coisas aqui: código, Git, revisão, banco, segurança e deploy. Documento vivo — qualquer um propõe melhoria."
          primaryAction={
            <Button onClick={() => setEditando({ titulo: "", categoria: CATEGORIAS_PADRAO[0], conteudo: "", tags: [] })}>
              <Plus /> Novo padrão
            </Button>
          }
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <aside className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nos padrões…" className="pl-9" />
          </div>
          {categorias.map((c) => (
            <div key={c}>
              <p className="mb-1 px-2 text-[11px] font-medium uppercase tracking-[0.12em] text-gray-500">{c}</p>
              {lista
                .filter((p) => p.categoria === c)
                .map((p) => (
                  <Link
                    key={p.id}
                    to={`/padroes/${p.id}`}
                    className={cn(
                      "block rounded-md px-2 py-1.5 text-sm transition-colors",
                      atual?.id === p.id ? "bg-gray-800/60 text-white" : "text-white/60 hover:bg-gray-800/40 hover:text-white",
                    )}
                  >
                    {p.titulo}
                  </Link>
                ))}
            </div>
          ))}
          {lista.length === 0 && <p className="px-2 text-sm text-muted-foreground">Nada encontrado.</p>}
        </aside>

        <section className="min-w-0 rounded-xl border border-gray-800/60 bg-gray-900/20 p-6">
          {editando ? (
            <Editor
              inicial={editando}
              onCancelar={() => setEditando(null)}
              onSalvo={async (novoId) => {
                setEditando(null);
                await qc.invalidateQueries();
                navigate(`/padroes/${novoId}`);
              }}
            />
          ) : atual ? (
            <article>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.12em] text-gray-500">{atual.categoria}</p>
                  <h2 className="text-gradient mt-1 text-2xl font-medium">{atual.titulo}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Atualizado {tempoRelativo(atual.updated_at)}
                    {atual.autor ? ` por ${atual.autor.nome}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditando(atual)}>
                    <Pencil /> Editar
                  </Button>
                  {isCoordenador && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Excluir"
                      className="text-destructive"
                      onClick={async () => {
                        if (!(await confirmar(`Excluir o padrão "${atual.titulo}"?`))) return;
                        await excluirPadrao(atual.id);
                        await qc.invalidateQueries();
                        navigate("/padroes");
                      }}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </div>
              <Tags tags={atual.tags} className="mb-4" />
              <RichTextContent value={atual.conteudo} className="rich-text-content text-sm leading-relaxed" />
            </article>
          ) : (
            <EmptyState icon={<BookMarked />} title="Escolha um padrão" description="Ou crie o primeiro." className="border-0 bg-transparent" />
          )}
        </section>
      </div>
    </PageShell>
  );
}

function Editor({
  inicial,
  onCancelar,
  onSalvo,
}: {
  inicial: Partial<Padrao>;
  onCancelar: () => void;
  onSalvo: (id: string) => void;
}) {
  const [f, setF] = useState<Partial<Padrao>>(inicial);
  const set = <K extends keyof Padrao>(k: K, v: Padrao[K]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div className="grid gap-1.5">
          <Label>Título</Label>
          <Input value={f.titulo ?? ""} onChange={(e) => set("titulo", e.target.value)} autoFocus />
        </div>
        <div className="grid gap-1.5">
          <Label>Categoria</Label>
          <Select value={f.categoria} onValueChange={(v) => set("categoria", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {CATEGORIAS_PADRAO.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label>Conteúdo</Label>
        <CardRichTextEditor value={f.conteudo ?? ""} onChange={(html) => set("conteudo", html)} placeholder="Regra, exemplo certo, exemplo errado, por quê…" />
      </div>
      <div className="grid gap-1.5">
        <Label>Tags</Label>
        <TagInput value={f.tags ?? []} onChange={(v) => set("tags", v)} />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancelar}>Cancelar</Button>
        <Button
          onClick={async () => {
            if (!f.titulo?.trim()) return toast.error("Informe o título.");
            const id = await salvarPadrao({ ...f, titulo: f.titulo.trim() } as Padrao);
            toast.success("Padrão salvo");
            onSalvo(id);
          }}
        >
          Salvar
        </Button>
      </div>
    </div>
  );
}
