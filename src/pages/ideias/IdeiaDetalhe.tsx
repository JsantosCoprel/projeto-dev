import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  CornerUpLeft,
  ExternalLink,
  Lightbulb,
  MessageSquare,
  Pencil,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  atualizarIdeia,
  buscarIdeia,
  comentarIdeia,
  decidir,
  enviarParaAprovacao,
  excluirIdeia,
  ESFORCO_LABEL,
  STATUS_IDEIA,
  type Decisao,
  type EventoIdeia,
} from "@/services/ideiasService";
import { aprovadoresDaEtapa, descreverRegra, listarEtapas, podeDecidir } from "@/services/workflowService";
import { PageHeader, PageShell, LoadingSkeleton } from "@/components/shell";
import { PessoaAvatar, Secao, StatusPill, Tags, dataCurta, tempoRelativo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { IdeiaForm } from "./IdeiaForm";
import NaoEncontrado from "@/pages/NaoEncontrado";

const EVENTO: Record<EventoIdeia["tipo"], { texto: string; cls: string }> = {
  criada: { texto: "criou a ideia", cls: "bg-gray-500" },
  editada: { texto: "editou a ideia", cls: "bg-gray-700" },
  enviada: { texto: "enviou para aprovação", cls: "bg-blue-500" },
  reenviada: { texto: "reenviou após ajustes", cls: "bg-blue-500" },
  aprovou: { texto: "aprovou", cls: "bg-emerald-500" },
  avancou: { texto: "→ avançou para", cls: "bg-emerald-300" },
  reprovou: { texto: "reprovou", cls: "bg-red-500" },
  devolveu: { texto: "devolveu para ajuste", cls: "bg-orange-500" },
  comentario: { texto: "comentou", cls: "bg-violet-400" },
  aprovada: { texto: "aprovação final — entrou na fila de projetos", cls: "bg-coprel-lime" },
};

export default function IdeiaDetalhe() {
  const { id = "" } = useParams();
  const { profile, perfis } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editando, setEditando] = useState(false);
  const [parecer, setParecer] = useState("");
  const [comentario, setComentario] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const q = useQuery({ queryKey: ["ideia", id], queryFn: () => buscarIdeia(id) });
  const etapasQ = useQuery({ queryKey: ["etapas"], queryFn: listarEtapas });
  const etapas = etapasQ.data ?? [];

  if (q.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;
  if (!q.data) return <NaoEncontrado />;

  const { ideia, eventos } = q.data;
  const etapaAtual = etapas.find((e) => e.id === ideia.etapa_id);
  const idxAtual = etapas.findIndex((e) => e.id === ideia.etapa_id);
  const souAutor = ideia.autor_id === profile?.id;
  const jaAprovei = (ideia.aprovacoes_etapa ?? []).includes(profile?.id ?? "");
  const possoDecidir = ideia.status === "em_aprovacao" && podeDecidir(etapaAtual, profile) && !jaAprovei && !souAutor;
  const podeEditar = souAutor && (ideia.status === "rascunho" || ideia.status === "devolvida");

  const recarregar = () => qc.invalidateQueries();

  const executar = async (fn: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    try {
      await fn();
      toast.success(ok);
      await recarregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    } finally {
      setOcupado(false);
    }
  };

  const onDecidir = (d: Decisao) =>
    executar(async () => {
      await decidir(ideia.id, d, parecer);
      setParecer("");
    }, d === "aprovar" ? "Aprovação registrada" : d === "reprovar" ? "Ideia reprovada" : "Ideia devolvida ao autor");

  const passoStatus = (i: number) => {
    if (ideia.status === "aprovada") return "feito";
    if (ideia.status === "rascunho") return "pendente";
    if (i < idxAtual) return "feito";
    if (i === idxAtual) return ideia.status === "reprovada" ? "reprovado" : ideia.status === "devolvida" ? "devolvido" : "atual";
    return "pendente";
  };

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/ideias", [{ label: ideia.titulo }])}
          icon={<Lightbulb />}
          title={ideia.titulo}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <StatusPill {...STATUS_IDEIA[ideia.status]} />
              <span>
                por <b>{ideia.autor?.nome ?? "—"}</b> · {dataCurta(ideia.created_at)}
              </span>
            </span>
          }
          secondaryActions={
            <>
              {podeEditar && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditando(true)}>
                  <Pencil className="h-4 w-4" /> Editar
                </Button>
              )}
              {souAutor && ideia.status === "rascunho" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-destructive"
                  onClick={async () => {
                    if (!(await confirmar("Excluir este rascunho?"))) return;
                    await excluirIdeia(ideia.id);
                    await recarregar();
                    navigate("/ideias");
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Excluir
                </Button>
              )}
            </>
          }
          primaryAction={
            souAutor && (ideia.status === "rascunho" || ideia.status === "devolvida") ? (
              <Button
                className="gap-1.5"
                disabled={ocupado}
                onClick={() => executar(() => enviarParaAprovacao(ideia.id), "Enviada para aprovação")}
              >
                <Send className="h-4 w-4" /> {ideia.status === "devolvida" ? "Reenviar" : "Enviar para aprovação"}
              </Button>
            ) : ideia.projeto_id ? (
              <Button asChild className="gap-1.5" variant="secondary">
                <Link to={`/projetos/${ideia.projeto_id}`}>
                  Ver projeto na fila <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : undefined
          }
        />
      }
    >
      {/* Etapas do fluxo */}
      <div className="overflow-x-auto rounded-xl border bg-card p-4 shadow-sm">
        <ol className="flex min-w-max items-center gap-2">
          {etapas.map((e, i) => {
            const st = passoStatus(i);
            return (
              <li key={e.id} className="flex items-center gap-2">
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2",
                    st === "atual" && "border-primary bg-primary/5 ring-2 ring-primary/20",
                    st === "devolvido" && "border-orange-500/40 bg-orange-500/10",
                    st === "reprovado" && "border-red-500/40 bg-red-500/10",
                    st === "feito" && "border-emerald-500/30 bg-emerald-500/10",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white",
                      st === "feito" ? "bg-emerald-500" : st === "pendente" ? "bg-gray-700" : "",
                    )}
                    style={st === "atual" || st === "devolvido" || st === "reprovado" ? { background: e.cor } : undefined}
                  >
                    {st === "feito" ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{e.nome}</p>
                    <p className="text-[11px] text-muted-foreground">{descreverRegra(e, perfis)}</p>
                  </div>
                </div>
                {i < etapas.length - 1 && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
              </li>
            );
          })}
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
          <li
            className={cn(
              "rounded-lg border px-3 py-2 text-sm font-semibold",
              ideia.status === "aprovada" ? "border-coprel-lime/60 bg-coprel-lime/10 text-coprel-lime" : "text-muted-foreground",
            )}
          >
            Fila de projetos
          </li>
        </ol>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {possoDecidir && etapaAtual && (
            <Secao titulo={`Sua decisão · ${etapaAtual.nome}`} className="border-primary/40 ring-2 ring-primary/10">
              {etapaAtual.descricao && <p className="mb-2 text-sm text-muted-foreground">{etapaAtual.descricao}</p>}
              {etapaAtual.regra === "todos" && (
                <p className="mb-2 text-xs text-muted-foreground">
                  Esta etapa exige todos: {(ideia.aprovacoes_etapa ?? []).length} de {aprovadoresDaEtapa(etapaAtual, perfis).length} já aprovaram.
                </p>
              )}
              <Textarea
                value={parecer}
                onChange={(e) => setParecer(e.target.value)}
                placeholder={etapaAtual.exige_parecer ? "Parecer (obrigatório)…" : "Parecer (opcional para aprovar, obrigatório para devolver/reprovar)…"}
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button disabled={ocupado} className="gap-1.5 bg-emerald-500 text-black hover:bg-emerald-400" onClick={() => onDecidir("aprovar")}>
                  <ThumbsUp className="h-4 w-4" /> Aprovar
                </Button>
                <Button disabled={ocupado} variant="outline" className="gap-1.5" onClick={() => onDecidir("devolver")}>
                  <CornerUpLeft className="h-4 w-4" /> Devolver para ajuste
                </Button>
                <Button disabled={ocupado} variant="outline" className="gap-1.5 text-destructive" onClick={() => onDecidir("reprovar")}>
                  <ThumbsDown className="h-4 w-4" /> Reprovar
                </Button>
              </div>
            </Secao>
          )}
          {jaAprovei && ideia.status === "em_aprovacao" && (
            <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
              Você já aprovou esta etapa. Aguardando os demais aprovadores.
            </p>
          )}

          <Secao titulo="A ideia">
            <dl className="space-y-4 text-sm">
              <Bloco titulo="Problema" texto={ideia.problema} />
              <Bloco titulo="Proposta" texto={ideia.proposta} />
              <Bloco titulo="Benefício esperado" texto={ideia.beneficio} />
            </dl>
          </Secao>

          <Secao titulo="Histórico e discussão">
            <ol className="relative space-y-4 border-l pl-5">
              {eventos.map((ev) => (
                <li key={ev.id} className="relative">
                  <span className={cn("absolute -left-[26px] top-1.5 h-3 w-3 rounded-full ring-4 ring-card", EVENTO[ev.tipo]?.cls)} />
                  <p className="text-sm">
                    {ev.tipo === "avancou" ? (
                      <span className="text-muted-foreground">Seguiu para</span>
                    ) : (
                      <>
                        <b>{ev.autor?.nome ?? "Sistema"}</b> {EVENTO[ev.tipo]?.texto}
                      </>
                    )}
                    {ev.etapa && ev.tipo !== "comentario" && ev.tipo !== "criada" && (
                      <span className={ev.tipo === "avancou" ? "font-semibold" : "text-muted-foreground"}>
                        {ev.tipo === "avancou" ? " " : " · "}
                        {ev.etapa.nome}
                      </span>
                    )}
                    <span className="ml-2 text-[11px] text-muted-foreground">{tempoRelativo(ev.created_at)}</span>
                  </p>
                  {ev.texto && (
                    <p
                      className={cn(
                        "mt-1 whitespace-pre-wrap rounded-lg px-3 py-2 text-sm",
                        ev.tipo === "comentario" ? "bg-gray-900/60" : "border border-gray-800 bg-black",
                      )}
                    >
                      {ev.texto}
                    </p>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-4 flex gap-2">
              <PessoaAvatar id={profile?.id} nome={profile?.nome} className="mt-1 h-8 w-8" />
              <div className="flex-1">
                <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Comente, sugira, faça perguntas…" className="min-h-[60px]" />
                <Button
                  size="sm"
                  className="mt-2 gap-1.5"
                  disabled={!comentario.trim() || ocupado}
                  onClick={() =>
                    executar(async () => {
                      await comentarIdeia(ideia.id, comentario);
                      setComentario("");
                    }, "Comentário publicado")
                  }
                >
                  <MessageSquare className="h-4 w-4" /> Comentar
                </Button>
              </div>
            </div>
          </Secao>
        </div>

        <div className="space-y-6">
          <Secao titulo="Detalhes">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Esforço estimado</dt>
                <dd className="font-medium">{ESFORCO_LABEL[ideia.esforco]}</dd>
              </div>
              {ideia.areas?.length > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">Áreas / sistemas</dt>
                  <dd className="mt-1 flex flex-wrap gap-1">
                    {ideia.areas.map((a) => (
                      <span key={a} className="rounded bg-muted px-2 py-0.5 text-xs">
                        {a}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {ideia.tags?.length > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">Tags</dt>
                  <dd className="mt-1">
                    <Tags tags={ideia.tags} />
                  </dd>
                </div>
              )}
              {ideia.links?.length > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">Links</dt>
                  <dd className="mt-1 space-y-1">
                    {ideia.links.map((l, i) => (
                      <a key={i} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline">
                        <ExternalLink className="h-3.5 w-3.5" /> {l.titulo || l.url}
                      </a>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </Secao>
          {etapaAtual && ideia.status === "em_aprovacao" && (
            <Secao titulo={<span className="flex items-center gap-1.5"><Users className="h-4 w-4" /> Quem decide agora</span>}>
              <ul className="space-y-2">
                {aprovadoresDaEtapa(etapaAtual, perfis).filter((p) => p.id !== ideia.autor_id).map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm">
                    <PessoaAvatar id={p.id} nome={p.nome} className="h-6 w-6" />
                    <span className="flex-1">{p.nome}</span>
                    {(ideia.aprovacoes_etapa ?? []).includes(p.id) && <Check className="h-4 w-4 text-emerald-400" />}
                  </li>
                ))}
              </ul>
            </Secao>
          )}
        </div>
      </div>

      <IdeiaForm
        open={editando}
        onOpenChange={setEditando}
        inicial={ideia}
        onSalvar={async (input, enviar) => {
          await atualizarIdeia(ideia.id, input);
          if (enviar) await enviarParaAprovacao(ideia.id);
          await recarregar();
          toast.success(enviar ? "Ideia reenviada" : "Ideia atualizada");
        }}
      />
    </PageShell>
  );
}

function Bloco({ titulo, texto }: { titulo: string; texto: string }) {
  if (!texto?.trim()) return null;
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-primary">{titulo}</dt>
      <dd className="mt-1 whitespace-pre-wrap leading-relaxed">{texto}</dd>
    </div>
  );
}
