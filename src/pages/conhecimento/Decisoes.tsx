import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Scale, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  STATUS_DECISAO,
  codigoAdr,
  excluirDecisao,
  listarDecisoes,
  listarSistemas,
  salvarDecisao,
  type Decisao,
  type StatusDecisao,
} from "@/services/conhecimentoService";
import { listarProjetos } from "@/services/projetosService";
import { EmptyState, LoadingSkeleton, PageHeader, PageShell } from "@/components/shell";
import { Secao, StatusPill, TagInput, Tags, dataCurta } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";
import NaoEncontrado from "@/pages/NaoEncontrado";

const SECOES: { campo: "contexto" | "decisao" | "alternativas" | "consequencias"; titulo: string; ajuda: string }[] = [
  { campo: "contexto", titulo: "Contexto", ajuda: "Qual problema ou situação exigiu a decisão? Quais restrições existiam?" },
  { campo: "decisao", titulo: "Decisão", ajuda: "O que foi decidido, de forma direta." },
  { campo: "alternativas", titulo: "Alternativas consideradas", ajuda: "O que mais foi avaliado e por que não foi escolhido." },
  { campo: "consequencias", titulo: "Consequências", ajuda: "O que fica mais fácil, o que fica mais difícil, riscos assumidos." },
];

export default function Decisoes() {
  const q = useQuery({ queryKey: ["decisoes"], queryFn: listarDecisoes });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<StatusDecisao | "todas">("todas");
  const aberto = params.get("nova") === "1";

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (q.data ?? []).filter(
      (d) =>
        (filtro === "todas" || d.status === filtro) &&
        (!t || [d.titulo, d.contexto, d.decisao, codigoAdr(d.numero), ...d.tags, d.sistema?.nome].join(" ").toLowerCase().includes(t)),
    );
  }, [q.data, busca, filtro]);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/decisoes")}
          icon={<Scale />}
          title="Decisões técnicas"
          description="Registro de decisões de arquitetura (ADR): o porquê das escolhas fica guardado, mesmo quando as pessoas mudam."
          primaryAction={
            <Button onClick={() => setParams({ nova: "1" })}>
              <Plus /> Registrar decisão
            </Button>
          }
        />
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar decisões…" className="pl-9" />
        </div>
        {(["todas", ...Object.keys(STATUS_DECISAO)] as (StatusDecisao | "todas")[]).map((s) => (
          <button
            key={s}
            onClick={() => setFiltro(s)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs",
              filtro === s ? "bg-white text-black" : "bg-gray-900 text-gray-400 hover:text-white",
            )}
          >
            {s === "todas" ? "Todas" : STATUS_DECISAO[s].label}
          </button>
        ))}
      </div>
      {lista.length === 0 && !q.isLoading ? (
        <EmptyState icon={<Scale />} title="Nenhuma decisão" description="Registre a primeira: escolha de framework, banco, padrão de autenticação…" />
      ) : (
        <ul className="divide-y divide-gray-800/60 rounded-xl border border-gray-800/60">
          {lista.map((d) => (
            <li key={d.id}>
              <Link to={`/decisoes/${d.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-gray-900/40">
                <span className="w-16 font-mono text-xs text-gray-500">{codigoAdr(d.numero)}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{d.titulo}</p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">{d.decisao || d.contexto}</p>
                </div>
                <span className="hidden text-xs text-muted-foreground md:block">
                  {d.sistema?.nome ?? d.projeto?.codigo ?? ""}
                </span>
                <span className="hidden w-24 text-right text-xs text-muted-foreground sm:block">{dataCurta(d.created_at)}</span>
                <StatusPill {...STATUS_DECISAO[d.status]} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <DecisaoForm
        open={aberto}
        onOpenChange={(o) => !o && setParams({}, { replace: true })}
        projetoInicial={params.get("projeto")}
        onSalvo={async (id) => {
          await qc.invalidateQueries();
          setTimeout(() => navigate(`/decisoes/${id}`), 0);
        }}
      />
    </PageShell>
  );
}

export function DecisaoDetalhe() {
  const { id = "" } = useParams();
  const { isCoordenador } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editar, setEditar] = useState(false);
  const q = useQuery({ queryKey: ["decisoes"], queryFn: listarDecisoes });
  if (q.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;
  const d = q.data?.find((x) => x.id === id);
  if (!d) return <NaoEncontrado />;
  const substituta = q.data?.find((x) => x.id === d.substituida_por);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/decisoes", [{ label: codigoAdr(d.numero) }])}
          icon={<Scale />}
          title={d.titulo}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs">{codigoAdr(d.numero)}</span>
              <StatusPill {...STATUS_DECISAO[d.status]} />
              <span>por {d.autor?.nome ?? "—"} · {dataCurta(d.created_at)}</span>
            </span>
          }
          secondaryActions={
            <>
              <Button variant="outline" size="sm" onClick={() => setEditar(true)}>
                <Pencil /> Editar
              </Button>
              {isCoordenador && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  aria-label="Excluir"
                  onClick={async () => {
                    if (!(await confirmar(`Excluir ${codigoAdr(d.numero)}? Prefira marcar como "Substituída" para manter o histórico.`))) return;
                    await excluirDecisao(d.id);
                    await qc.invalidateQueries();
                    navigate("/decisoes");
                  }}
                >
                  <Trash2 />
                </Button>
              )}
            </>
          }
        />
      }
    >
      {substituta && (
        <p className="mb-6 rounded-lg border border-gray-700 bg-gray-900/40 px-4 py-3 text-sm">
          Substituída por{" "}
          <Link to={`/decisoes/${substituta.id}`} className="underline">
            {codigoAdr(substituta.numero)} · {substituta.titulo}
          </Link>
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {SECOES.map((s) => (
            <Secao key={s.campo} titulo={s.titulo}>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{d[s.campo] || <span className="text-muted-foreground">—</span>}</p>
            </Secao>
          ))}
        </div>
        <Secao titulo="Ligações">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Projeto</dt>
              <dd>{d.projeto ? <Link className="hover:underline" to={`/projetos/${d.projeto.id}`}>{d.projeto.codigo} · {d.projeto.titulo}</Link> : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Sistema</dt>
              <dd>{d.sistema ? <Link className="hover:underline" to={`/sistemas/${d.sistema.id}`}>{d.sistema.nome}</Link> : "—"}</dd>
            </div>
            {d.tags.length > 0 && (
              <div>
                <dt className="text-xs text-muted-foreground">Tags</dt>
                <dd className="mt-1"><Tags tags={d.tags} /></dd>
              </div>
            )}
          </dl>
        </Secao>
      </div>
      <DecisaoForm open={editar} onOpenChange={setEditar} inicial={d} onSalvo={() => qc.invalidateQueries()} />
    </PageShell>
  );
}

function DecisaoForm({
  open,
  onOpenChange,
  inicial,
  projetoInicial,
  onSalvo,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inicial?: Decisao;
  projetoInicial?: string | null;
  onSalvo: (id: string) => void;
}) {
  const pQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos, enabled: open });
  const sQ = useQuery({ queryKey: ["sistemas"], queryFn: listarSistemas, enabled: open });
  const dQ = useQuery({ queryKey: ["decisoes"], queryFn: listarDecisoes, enabled: open });
  const [f, setF] = useState<Partial<Decisao>>({});
  useEffect(() => {
    if (!open) return;
    setF(
      inicial
        ? { ...inicial }
        : { titulo: "", status: "proposta", contexto: "", decisao: "", alternativas: "", consequencias: "", tags: [], projeto_id: projetoInicial ?? null, sistema_id: null },
    );
  }, [open, inicial, projetoInicial]);
  const set = <K extends keyof Decisao>(k: K, v: Decisao[K]) => setF((p) => ({ ...p, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{inicial ? `Editar ${codigoAdr(inicial.numero)}` : "Registrar decisão técnica"}</DialogTitle>
          <DialogDescription>Formato ADR: contexto → decisão → alternativas → consequências.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>Título</Label>
            <Input value={f.titulo ?? ""} onChange={(e) => set("titulo", e.target.value)} placeholder="Ex.: Usar fila para geração de PDF de faturas" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Status</Label>
              <Select value={f.status} onValueChange={(v) => set("status", v as StatusDecisao)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS_DECISAO) as StatusDecisao[]).map((k) => (
                    <SelectItem key={k} value={k}>{STATUS_DECISAO[k].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Projeto</Label>
              <Select value={f.projeto_id ?? "nenhum"} onValueChange={(v) => set("projeto_id", v === "nenhum" ? null : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhum">Nenhum</SelectItem>
                  {(pQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.codigo} · {p.titulo}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Sistema</Label>
              <Select value={f.sistema_id ?? "nenhum"} onValueChange={(v) => set("sistema_id", v === "nenhum" ? null : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhum">Nenhum</SelectItem>
                  {(sQ.data ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {f.status === "substituida" && (
            <div className="grid gap-1.5">
              <Label>Substituída por</Label>
              <Select value={f.substituida_por ?? "nenhum"} onValueChange={(v) => set("substituida_por", v === "nenhum" ? null : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhum">—</SelectItem>
                  {(dQ.data ?? []).filter((x) => x.id !== inicial?.id).map((x) => (
                    <SelectItem key={x.id} value={x.id}>{codigoAdr(x.numero)} · {x.titulo}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {SECOES.map((s) => (
            <div key={s.campo} className="grid gap-1.5">
              <Label>{s.titulo}</Label>
              <Textarea value={(f[s.campo] as string) ?? ""} onChange={(e) => set(s.campo, e.target.value)} placeholder={s.ajuda} />
            </div>
          ))}
          <div className="grid gap-1.5">
            <Label>Tags</Label>
            <TagInput value={f.tags ?? []} onChange={(v) => set("tags", v)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            onClick={async () => {
              if (!f.titulo?.trim()) return toast.error("Informe o título.");
              const id = await salvarDecisao({ ...f, titulo: f.titulo.trim() } as Decisao);
              onSalvo(id);
              onOpenChange(false);
            }}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
