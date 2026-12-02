import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, ExternalLink, Pencil, Plus, Search, Server, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  CRITICIDADE,
  STATUS_SISTEMA,
  excluirSistema,
  listarDecisoes,
  listarSistemas,
  salvarSistema,
  codigoAdr,
  type Criticidade,
  type Sistema,
  type StatusSistema,
} from "@/services/conhecimentoService";
import { listarProjetos, STATUS_PROJETO } from "@/services/projetosService";
import { EmptyState, LoadingSkeleton, PageHeader, PageShell } from "@/components/shell";
import { PessoaAvatar, Secao, StatusPill, TagInput } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import NaoEncontrado from "@/pages/NaoEncontrado";

export default function Sistemas() {
  const q = useQuery({ queryKey: ["sistemas"], queryFn: listarSistemas });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState(false);
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (q.data ?? []).filter((s) =>
      !t ? true : [s.nome, s.sigla, s.descricao, s.area, s.servidor, ...s.tecnologias].join(" ").toLowerCase().includes(t),
    );
  }, [q.data, busca]);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/sistemas")}
          icon={<Boxes />}
          title="Sistemas"
          description="Tudo o que o time mantém: tecnologia, responsável, onde roda, repositório e com quem conversa."
          primaryAction={
            <Button onClick={() => setNovo(true)}>
              <Plus /> Catalogar sistema
            </Button>
          }
        />
      }
    >
      <div className="relative mb-5 max-w-md">
        <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, tecnologia, servidor, área…" className="pl-9" />
      </div>
      {lista.length === 0 && !q.isLoading ? (
        <EmptyState icon={<Boxes />} title="Nenhum sistema" description="Cadastre os sistemas que o time mantém." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-800/60">
          <table className="w-full text-sm">
            <thead className="bg-gray-900/40 text-left text-xs uppercase tracking-wider text-gray-400">
              <tr>
                <th className="px-4 py-3 font-medium">Sistema</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Tecnologias</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Responsável</th>
                <th className="px-4 py-3 font-medium">Criticidade</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {lista.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-gray-900/40" onClick={() => navigate(`/sistemas/${s.id}`)}>
                  <td className="px-4 py-3">
                    <p className="font-medium">
                      {s.sigla && <span className="mr-2 font-mono text-xs text-gray-500">{s.sigla}</span>}
                      {s.nome}
                    </p>
                    <p className="line-clamp-1 text-xs text-muted-foreground">{s.descricao}</p>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {s.tecnologias.slice(0, 4).map((t) => (
                        <span key={t} className="rounded border border-gray-800 px-1.5 py-0.5 text-[11px] text-gray-300">
                          {t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    {s.responsavel ? (
                      <span className="flex items-center gap-2">
                        <PessoaAvatar id={s.responsavel.id} nome={s.responsavel.nome} className="h-6 w-6" />
                        {s.responsavel.nome}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill {...CRITICIDADE[s.criticidade]} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill {...STATUS_SISTEMA[s.status]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SistemaForm
        open={novo}
        onOpenChange={setNovo}
        onSalvo={async (id) => {
          await qc.invalidateQueries();
          navigate(`/sistemas/${id}`);
        }}
      />
    </PageShell>
  );
}

export function SistemaDetalhe() {
  const { id = "" } = useParams();
  const { isCoordenador } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editar, setEditar] = useState(false);
  const sQ = useQuery({ queryKey: ["sistemas"], queryFn: listarSistemas });
  const pQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos });
  const dQ = useQuery({ queryKey: ["decisoes"], queryFn: listarDecisoes });
  if (sQ.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;
  const s = sQ.data?.find((x) => x.id === id);
  if (!s) return <NaoEncontrado />;
  const todos = sQ.data ?? [];
  const integra = todos.filter((x) => s.integracoes.includes(x.id));
  const usadoPor = todos.filter((x) => x.integracoes.includes(s.id));
  const projetos = (pQ.data ?? []).filter((p) => p.sistema_ids?.includes(s.id));
  const decisoes = (dQ.data ?? []).filter((d) => d.sistema_id === s.id);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/sistemas", [{ label: s.nome }])}
          icon={<Server />}
          title={s.nome}
          description={
            <span className="flex flex-wrap items-center gap-2">
              {s.sigla && <span className="font-mono text-xs">{s.sigla}</span>}
              <StatusPill {...STATUS_SISTEMA[s.status]} />
              <StatusPill {...CRITICIDADE[s.criticidade]} />
              {s.area && <span>· {s.area}</span>}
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
                    if (!(await confirmar(`Excluir o sistema "${s.nome}" do catálogo?`))) return;
                    await excluirSistema(s.id);
                    await qc.invalidateQueries();
                    navigate("/sistemas");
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
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Secao titulo="Sobre">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{s.descricao || "—"}</p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {s.tecnologias.map((t) => (
                <span key={t} className="rounded-md border border-gray-800 bg-gray-900/40 px-2 py-0.5 text-xs">
                  {t}
                </span>
              ))}
            </div>
          </Secao>
          <Secao titulo="Integrações">
            <div className="grid gap-4 sm:grid-cols-2">
              <ListaSistemas titulo="Conversa com" lista={integra} />
              <ListaSistemas titulo="É usado por" lista={usadoPor} />
            </div>
          </Secao>
          <Secao titulo={`Projetos (${projetos.length})`}>
            {projetos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum projeto ligado a este sistema.</p>
            ) : (
              <ul className="space-y-1">
                {projetos.map((p) => (
                  <li key={p.id}>
                    <Link to={`/projetos/${p.id}`} className="flex items-center gap-2 rounded p-1.5 text-sm hover:bg-gray-800/40">
                      <span className="font-mono text-xs text-gray-500">{p.codigo}</span>
                      <span className="flex-1 truncate">{p.titulo}</span>
                      <StatusPill {...STATUS_PROJETO[p.status]} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Secao>
          <Secao titulo={`Decisões técnicas (${decisoes.length})`}>
            {decisoes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma decisão registrada para este sistema.</p>
            ) : (
              <ul className="space-y-1">
                {decisoes.map((d) => (
                  <li key={d.id}>
                    <Link to={`/decisoes/${d.id}`} className="flex gap-2 rounded p-1.5 text-sm hover:bg-gray-800/40">
                      <span className="font-mono text-xs text-gray-500">{codigoAdr(d.numero)}</span> {d.titulo}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Secao>
        </div>
        <Secao titulo="Ficha técnica">
          <dl className="space-y-3 text-sm">
            <Campo label="Responsável">
              {s.responsavel ? (
                <span className="flex items-center gap-2">
                  <PessoaAvatar id={s.responsavel.id} nome={s.responsavel.nome} className="h-6 w-6" /> {s.responsavel.nome}
                </span>
              ) : (
                "—"
              )}
            </Campo>
            <Campo label="Servidor / onde roda">{s.servidor ?? "—"}</Campo>
            <Campo label="Produção">{s.url_producao ? <Ext href={s.url_producao} /> : "—"}</Campo>
            <Campo label="Repositório">{s.repositorio ? <Ext href={s.repositorio} /> : "—"}</Campo>
          </dl>
        </Secao>
      </div>
      <SistemaForm open={editar} onOpenChange={setEditar} inicial={s} onSalvo={() => qc.invalidateQueries()} />
    </PageShell>
  );
}

function ListaSistemas({ titulo, lista }: { titulo: string; lista: Sistema[] }) {
  return (
    <div>
      <p className="mb-2 text-xs text-muted-foreground">{titulo}</p>
      {lista.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {lista.map((x) => (
            <Link key={x.id} to={`/sistemas/${x.id}`} className="rounded-md border border-gray-800 px-2 py-1 text-xs hover:border-gray-600">
              {x.sigla ?? x.nome}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-all">{children}</dd>
    </div>
  );
}

function Ext({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:underline">
      <ExternalLink className="h-3.5 w-3.5 shrink-0" /> {href.replace(/^https?:\/\//, "")}
    </a>
  );
}

const VAZIO: Partial<Sistema> = {
  nome: "",
  sigla: null,
  descricao: "",
  tecnologias: [],
  responsavel_id: null,
  repositorio: null,
  url_producao: null,
  servidor: null,
  criticidade: "media",
  status: "ativo",
  integracoes: [],
  area: null,
};

function SistemaForm({
  open,
  onOpenChange,
  inicial,
  onSalvo,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inicial?: Sistema;
  onSalvo: (id: string) => void;
}) {
  const { perfis } = useAuth();
  const sQ = useQuery({ queryKey: ["sistemas"], queryFn: listarSistemas, enabled: open });
  const [f, setF] = useState<Partial<Sistema>>(VAZIO);
  useEffect(() => {
    if (open) setF(inicial ? { ...inicial } : VAZIO);
  }, [open, inicial]);
  const set = <K extends keyof Sistema>(k: K, v: Sistema[K]) => setF((p) => ({ ...p, [k]: v }));
  const outros = (sQ.data ?? []).filter((x) => x.id !== inicial?.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar sistema" : "Catalogar sistema"}</DialogTitle>
          <DialogDescription>Uma ficha por sistema. Quanto mais completa, menos conhecimento fica só na cabeça de alguém.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <div className="grid gap-1.5">
              <Label>Nome</Label>
              <Input value={f.nome ?? ""} onChange={(e) => set("nome", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Sigla</Label>
              <Input value={f.sigla ?? ""} onChange={(e) => set("sigla", e.target.value || null)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Descrição</Label>
            <Textarea value={f.descricao ?? ""} onChange={(e) => set("descricao", e.target.value)} placeholder="Para que serve, quem usa, principais funções" />
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="grid gap-1.5">
              <Label>Status</Label>
              <Select value={f.status} onValueChange={(v) => set("status", v as StatusSistema)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS_SISTEMA) as StatusSistema[]).map((k) => (
                    <SelectItem key={k} value={k}>{STATUS_SISTEMA[k].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Criticidade</Label>
              <Select value={f.criticidade} onValueChange={(v) => set("criticidade", v as Criticidade)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(CRITICIDADE) as Criticidade[]).map((k) => (
                    <SelectItem key={k} value={k}>{CRITICIDADE[k].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Responsável</Label>
              <Select value={f.responsavel_id ?? "ninguem"} onValueChange={(v) => set("responsavel_id", v === "ninguem" ? null : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguem">A definir</SelectItem>
                  {perfis.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Área</Label>
              <Input value={f.area ?? ""} onChange={(e) => set("area", e.target.value || null)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Tecnologias</Label>
            <TagInput normalizar={false} value={f.tecnologias ?? []} onChange={(v) => set("tecnologias", v)} placeholder="React, .NET, Oracle…" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Servidor / onde roda</Label>
              <Input value={f.servidor ?? ""} onChange={(e) => set("servidor", e.target.value || null)} />
            </div>
            <div className="grid gap-1.5">
              <Label>URL de produção</Label>
              <Input value={f.url_producao ?? ""} onChange={(e) => set("url_producao", e.target.value || null)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Repositório</Label>
              <Input value={f.repositorio ?? ""} onChange={(e) => set("repositorio", e.target.value || null)} />
            </div>
          </div>
          {outros.length > 0 && (
            <div className="grid gap-1.5">
              <Label>Integra com</Label>
              <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg border border-gray-800 p-3">
                {outros.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={(f.integracoes ?? []).includes(o.id)}
                      onCheckedChange={(c) =>
                        set("integracoes", c ? [...(f.integracoes ?? []), o.id] : (f.integracoes ?? []).filter((x) => x !== o.id))
                      }
                    />
                    {o.sigla ?? o.nome}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            onClick={async () => {
              if (!f.nome?.trim()) return toast.error("Informe o nome.");
              const id = await salvarSistema({ ...f, nome: f.nome.trim() } as Sistema);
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
