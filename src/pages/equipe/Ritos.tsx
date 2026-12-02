import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpenText, CalendarClock, FolderKanban, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  PAUTA_MODELO,
  TIPO_RITO,
  acoesParaCartoes,
  ataParaConteudo,
  buscarRito,
  excluirRito,
  listarRitos,
  salvarRito,
  type AcaoRito,
  type Rito,
  type TipoRito,
} from "@/services/equipeService";
import { EmptyState, LoadingSkeleton, PageHeader, PageShell } from "@/components/shell";
import { PessoaAvatar, Secao, StatusPill } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CardRichTextEditor } from "@/components/kanban/CardRichTextEditor";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import NaoEncontrado from "@/pages/NaoEncontrado";

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function Ritos() {
  const q = useQuery({ queryKey: ["ritos"], queryFn: listarRitos });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [novo, setNovo] = useState(false);
  const agora = new Date().toISOString();
  const proximos = (q.data ?? []).filter((r) => r.data >= agora).sort((a, b) => a.data.localeCompare(b.data));
  const anteriores = (q.data ?? []).filter((r) => r.data < agora);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/ritos")}
          icon={<CalendarClock />}
          title="Ritos do time"
          description="Daily, planejamento, retrospectiva e Encontro DEV com pauta e ata. As ações viram cartões e a ata vira conteúdo."
          primaryAction={
            <Button onClick={() => setNovo(true)}>
              <Plus /> Agendar rito
            </Button>
          }
        />
      }
    >
      {(q.data ?? []).length === 0 && !q.isLoading ? (
        <EmptyState icon={<CalendarClock />} title="Nenhum rito" description="Agende o próximo encontro do time." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <ListaRitos titulo="Próximos" ritos={proximos} />
          <ListaRitos titulo="Anteriores" ritos={anteriores} />
        </div>
      )}
      <NovoRito
        open={novo}
        onOpenChange={setNovo}
        onCriado={async (id) => {
          await qc.invalidateQueries();
          navigate(`/ritos/${id}`);
        }}
      />
    </PageShell>
  );
}

function ListaRitos({ titulo, ritos }: { titulo: string; ritos: Rito[] }) {
  return (
    <Secao titulo={`${titulo} (${ritos.length})`}>
      {ritos.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <ul className="divide-y divide-gray-800/60">
          {ritos.map((r) => (
            <li key={r.id}>
              <Link to={`/ritos/${r.id}`} className="flex items-center gap-3 py-2.5 hover:text-white">
                <span className="text-lg">{TIPO_RITO[r.tipo].icone}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{r.titulo}</p>
                  <p className="text-xs text-muted-foreground">
                    {TIPO_RITO[r.tipo].label} · {dataHora(r.data)} · {r.participantes.length} pessoa(s)
                  </p>
                </div>
                {r.acoes.length > 0 && <span className="text-xs text-muted-foreground">{r.acoes.length} ação(ões)</span>}
                <StatusPill
                  label={r.status === "realizado" ? "Realizado" : "Agendado"}
                  cls={r.status === "realizado" ? "bg-emerald-500/15 text-emerald-300" : "bg-gray-800 text-gray-300"}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}

function NovoRito({ open, onOpenChange, onCriado }: { open: boolean; onOpenChange: (o: boolean) => void; onCriado: (id: string) => void }) {
  const { perfis } = useAuth();
  const [tipo, setTipo] = useState<TipoRito>("encontro");
  const [titulo, setTitulo] = useState("");
  const [data, setData] = useState("");
  useEffect(() => {
    if (!open) return;
    const d = new Date(Date.now() + 86400000);
    d.setHours(9, 0, 0, 0);
    setData(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    setTitulo("");
    setTipo("encontro");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agendar rito</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Tipo</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as TipoRito)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(TIPO_RITO) as TipoRito[]).map((k) => (
                    <SelectItem key={k} value={k}>{TIPO_RITO[k].icone} {TIPO_RITO[k].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Data e hora</Label>
              <Input type="datetime-local" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Título</Label>
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={`${TIPO_RITO[tipo].label} #…`} />
          </div>
          <p className="text-xs text-muted-foreground">A pauta começa com o modelo de {TIPO_RITO[tipo].label.toLowerCase()} e todo o time como participante.</p>
        </div>
        <DialogFooter>
          <Button
            onClick={async () => {
              if (!data) return toast.error("Informe a data.");
              const id = await salvarRito({
                tipo,
                titulo: titulo.trim() || `${TIPO_RITO[tipo].label} ${new Date(data).toLocaleDateString("pt-BR")}`,
                data: new Date(data).toISOString(),
                pauta: PAUTA_MODELO[tipo],
                participantes: perfis.map((p) => p.id),
              });
              onOpenChange(false);
              onCriado(id);
            }}
          >
            Agendar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RitoDetalhe() {
  const { id = "" } = useParams();
  const { perfis } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["rito", id], queryFn: () => buscarRito(id) });
  const [r, setR] = useState<Rito | null>(null);
  const [novaAcao, setNovaAcao] = useState("");
  const [resp, setResp] = useState<string>("ninguem");
  useEffect(() => {
    if (q.data) setR(q.data);
  }, [q.data]);

  if (q.isLoading || (q.data && !r)) return <PageShell><LoadingSkeleton /></PageShell>;
  if (!q.data || !r) return <NaoEncontrado />;

  const salvar = async (patch: Partial<Rito>) => {
    const next = { ...r, ...patch };
    setR(next);
    await salvarRito(next);
    await qc.invalidateQueries({ queryKey: ["ritos"] });
  };
  const pendentes = r.acoes.filter((a) => !a.card_id).length;

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/ritos", [{ label: r.titulo }])}
          icon={<span className="text-lg">{TIPO_RITO[r.tipo].icone}</span>}
          title={r.titulo}
          description={`${TIPO_RITO[r.tipo].label} · ${dataHora(r.data)}`}
          secondaryActions={
            <Button
              variant="ghost"
              size="sm"
              aria-label="Excluir"
              className="text-destructive"
              onClick={async () => {
                if (!(await confirmar("Excluir este rito?"))) return;
                await excluirRito(r.id);
                await qc.invalidateQueries();
                navigate("/ritos");
              }}
            >
              <Trash2 />
            </Button>
          }
          primaryAction={
            r.aula_id ? (
              <Button asChild variant="secondary">
                <Link to={`/conteudo/aula/${r.aula_id}`}>
                  <BookOpenText /> Ver ata em Conteúdo
                </Link>
              </Button>
            ) : (
              <Button
                onClick={async () => {
                  const aulaId = await ataParaConteudo(r);
                  await qc.invalidateQueries();
                  toast.success("Ata publicada em Conteúdo → Encontros DEV");
                  setR({ ...r, aula_id: aulaId, status: "realizado" });
                }}
              >
                <BookOpenText /> Encerrar e publicar ata
              </Button>
            )
          }
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Secao titulo="Pauta">
            <CardRichTextEditor value={r.pauta} onChange={(html) => void salvar({ pauta: html })} />
          </Secao>
          <Secao titulo="Ata">
            <CardRichTextEditor value={r.ata} onChange={(html) => void salvar({ ata: html })} placeholder="O que foi discutido e decidido…" />
          </Secao>
        </div>
        <div className="space-y-6">
          <Secao
            titulo={`Ações (${r.acoes.length})`}
            acao={
              pendentes > 0 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 px-2 text-xs"
                  onClick={async () => {
                    const n = await acoesParaCartoes(r);
                    await qc.invalidateQueries();
                    toast.success(`${n} cartão(ões) criado(s) no quadro de Desenvolvimento`);
                  }}
                >
                  <FolderKanban /> Criar {pendentes} cartão(ões)
                </Button>
              ) : undefined
            }
          >
            <ul className="space-y-2">
              {r.acoes.map((a) => (
                <li key={a.id} className="group flex items-start gap-2 text-sm">
                  <PessoaAvatar id={a.responsavel_id} nome={perfis.find((p) => p.id === a.responsavel_id)?.nome ?? "?"} className="h-6 w-6" />
                  <span className="flex-1">{a.texto}</span>
                  {a.card_id ? (
                    <Link to={`/quadros/board/${a.board_id}?card=${a.card_id}`} className="text-xs text-muted-foreground hover:text-white" title="Abrir cartão">
                      <FolderKanban className="h-4 w-4" />
                    </Link>
                  ) : (
                    <button
                      className="opacity-0 group-hover:opacity-100"
                      aria-label="Remover ação"
                      onClick={() => void salvar({ acoes: r.acoes.filter((x) => x.id !== a.id) })}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <form
              className="mt-3 grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!novaAcao.trim()) return;
                const acao: AcaoRito = { id: String(Date.now()), texto: novaAcao.trim(), responsavel_id: resp === "ninguem" ? null : resp, card_id: null };
                void salvar({ acoes: [...r.acoes, acao] });
                setNovaAcao("");
              }}
            >
              <Input value={novaAcao} onChange={(e) => setNovaAcao(e.target.value)} placeholder="Nova ação" className="h-9" />
              <div className="flex gap-2">
                <Select value={resp} onValueChange={setResp}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguem">Sem responsável</SelectItem>
                    {perfis.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="secondary" type="submit"><Plus /></Button>
              </div>
            </form>
          </Secao>
          <Secao titulo={<span className="flex items-center gap-1.5"><Users className="h-4 w-4" /> Participantes</span>}>
            <ul className="space-y-1.5">
              {perfis.map((p) => (
                <li key={p.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={r.participantes.includes(p.id)}
                      onCheckedChange={(c) =>
                        void salvar({ participantes: c ? [...r.participantes, p.id] : r.participantes.filter((x) => x !== p.id) })
                      }
                    />
                    {p.nome}
                  </label>
                </li>
              ))}
            </ul>
          </Secao>
        </div>
      </div>
    </PageShell>
  );
}
