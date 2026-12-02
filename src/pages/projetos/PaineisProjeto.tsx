import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, ExternalLink, GitBranch, GitMerge, GitPullRequest, Mail, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  apontarHoras,
  dodPendentes,
  listarApontamentos,
  listarMarcos,
  mailtoSolicitante,
  marcarCriterio,
  minutosDoChecklist,
  moverCartaoDoProjeto,
  removerApontamento,
  removerMarco,
  salvarCriterios,
  salvarMarco,
  type Projeto,
} from "@/services/projetosService";
import { etapaSugerida, nomeDeBranch, pullRequestsDoProjeto, repoDoLink } from "@/services/githubService";
import { listarDecisoes, listarSistemas, codigoAdr, STATUS_DECISAO } from "@/services/conhecimentoService";
import { listaKanbanEhConcluida } from "@/lib/kanban-card";
import { Secao, StatusPill, dataCurta, tempoRelativo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const hoje = () => new Date().toISOString().slice(0, 10);

export function PainelPronto({ projeto: p, podeEditar }: { projeto: Projeto; podeEditar: boolean }) {
  const qc = useQueryClient();
  const { perfis } = useAuth();
  const [novo, setNovo] = useState("");
  const crit = p.criterios_pronto ?? [];
  const feitos = crit.filter((c) => c.feito).length;
  const pendentes = dodPendentes(p);
  const cardConcluido = !!p.card?.list && listaKanbanEhConcluida(p.card.list.nome);
  const recarregar = () => qc.invalidateQueries();

  return (
    <Secao titulo={`Definição de pronto · ${feitos}/${crit.length}`}>
      {cardConcluido && pendentes.length > 0 && (
        <p className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          O cartão está em “{p.card!.list!.nome}”, mas o projeto só conta como entregue quando todos os itens abaixo estiverem marcados.
        </p>
      )}
      <Progress value={crit.length ? (feitos / crit.length) * 100 : 0} className="mb-3 h-1.5" indicatorClassName="bg-coprel-lime" />
      <ul className="space-y-1.5">
        {crit.map((c) => (
          <li key={c.id} className="group flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              disabled={!podeEditar}
              checked={c.feito}
              onCheckedChange={async (v) => {
                await marcarCriterio(p, c.id, !!v);
                await recarregar();
              }}
            />
            <span className={cn("flex-1", c.feito && "text-muted-foreground line-through")}>{c.texto}</span>
            {c.feito && c.por && (
              <span className="text-[11px] text-muted-foreground">
                {perfis.find((x) => x.id === c.por)?.nome.split(" ")[0]} · {tempoRelativo(c.em)}
              </span>
            )}
            {podeEditar && (
              <button
                className="opacity-0 group-hover:opacity-100"
                aria-label="Remover critério"
                onClick={async () => {
                  await salvarCriterios(p.id, crit.filter((x) => x.id !== c.id));
                  await recarregar();
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {podeEditar && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!novo.trim()) return;
            await salvarCriterios(p.id, [...crit, { id: String(Date.now()), texto: novo.trim(), feito: false }]);
            setNovo("");
            await recarregar();
          }}
        >
          <Input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Critério específico deste projeto" className="h-9" />
          <Button size="sm" variant="secondary" type="submit">
            <Plus />
          </Button>
        </form>
      )}
    </Secao>
  );
}

export function PainelMarcos({ projeto: p, podeEditar }: { projeto: Projeto; podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["marcos", p.id], queryFn: () => listarMarcos(p.id) });
  const [titulo, setTitulo] = useState("");
  const [data, setData] = useState("");
  const marcos = q.data ?? [];
  const recarregar = () => qc.invalidateQueries();

  return (
    <Secao titulo="Marcos e versões">
      {marcos.length === 0 && <p className="text-sm text-muted-foreground">Divida a entrega em fases (MVP, piloto, fase 2…).</p>}
      <ol className="relative space-y-3 border-l border-gray-800 pl-5">
        {marcos.map((m) => {
          const atrasado = !m.data_real && m.data_prevista && m.data_prevista < hoje();
          return (
            <li key={m.id} className="group relative">
              <span
                className={cn(
                  "absolute -left-[27px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full ring-4 ring-black",
                  m.data_real ? "bg-coprel-lime" : atrasado ? "bg-red-500" : "bg-gray-600",
                )}
              />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className={cn("text-sm font-medium", m.data_real && "text-muted-foreground")}>{m.titulo}</p>
                  <p className={cn("text-xs text-muted-foreground", atrasado && "text-red-400")}>
                    {m.data_prevista ? `previsto ${dataCurta(m.data_prevista)}` : "sem data"}
                    {m.data_real ? ` · entregue ${dataCurta(m.data_real)}` : atrasado ? " · atrasado" : ""}
                  </p>
                </div>
                {podeEditar && (
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={async () => {
                        await salvarMarco({ ...m, data_real: m.data_real ? null : hoje() });
                        await recarregar();
                      }}
                    >
                      <Check /> {m.data_real ? "Reabrir" : "Entregue"}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label="Remover marco"
                      onClick={async () => {
                        await removerMarco(m.id);
                        await recarregar();
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {podeEditar && (
        <form
          className="mt-4 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!titulo.trim()) return;
            await salvarMarco({ projeto_id: p.id, titulo: titulo.trim(), data_prevista: data || null });
            setTitulo("");
            setData("");
            await recarregar();
          }}
        >
          <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Novo marco (ex.: MVP)" className="h-9" />
          <Input type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-9 w-40" />
          <Button size="sm" variant="secondary" type="submit">
            <Plus />
          </Button>
        </form>
      )}
    </Secao>
  );
}

export function PainelHoras({ projeto: p }: { projeto: Projeto }) {
  const qc = useQueryClient();
  const apQ = useQuery({ queryKey: ["apontamentos", p.id], queryFn: () => listarApontamentos(p.id) });
  const ckQ = useQuery({ queryKey: ["minutos-checklist", p.card_id], queryFn: () => minutosDoChecklist(p.card_id) });
  const [horas, setHoras] = useState("");
  const [desc, setDesc] = useState("");
  const [data, setData] = useState(hoje());
  const ap = apQ.data ?? [];
  const minApont = ap.reduce((s, a) => s + a.minutos, 0);
  const minCk = ckQ.data ?? 0;
  const total = (minApont + minCk) / 60;
  const prev = p.horas_previstas;

  return (
    <Secao titulo="Horas">
      <div className="flex items-end gap-4">
        <div>
          <p className="text-gradient text-3xl font-medium">{total.toFixed(1)}h</p>
          <p className="text-xs text-muted-foreground">registradas{prev ? ` de ${prev}h previstas` : ""}</p>
        </div>
        {prev ? (
          <div className="flex-1 pb-1.5">
            <Progress
              value={Math.min(100, (total / prev) * 100)}
              className="h-1.5"
              indicatorClassName={total > prev ? "bg-red-500" : "bg-coprel-lime"}
            />
          </div>
        ) : null}
      </div>
      {minCk > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Inclui {(minCk / 60).toFixed(1)}h medidas pelo “Iniciar” dos itens de checklist do cartão.
        </p>
      )}
      <form
        className="mt-3 grid grid-cols-[5rem_8.5rem_1fr_auto] gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await apontarHoras({ projeto_id: p.id, data, minutos: Math.round(Number(horas.replace(",", ".")) * 60), descricao: desc || null });
            setHoras("");
            setDesc("");
            await qc.invalidateQueries();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Erro");
          }
        }}
      >
        <Input value={horas} onChange={(e) => setHoras(e.target.value)} placeholder="Horas" className="h-9" inputMode="decimal" />
        <Input type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-9" />
        <Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="O que foi feito" className="h-9" />
        <Button size="sm" variant="secondary" type="submit">
          Apontar
        </Button>
      </form>
      {ap.length > 0 && (
        <ul className="mt-3 divide-y divide-gray-800/60 text-sm">
          {ap.slice(0, 8).map((a) => (
            <li key={a.id} className="group flex items-center gap-2 py-1.5">
              <span className="w-12 font-medium">{(a.minutos / 60).toFixed(1)}h</span>
              <span className="w-24 text-xs text-muted-foreground">{dataCurta(a.data)}</span>
              <span className="flex-1 truncate">{a.descricao ?? "—"}</span>
              <span className="text-xs text-muted-foreground">{a.pessoa?.nome.split(" ")[0]}</span>
              <button
                className="opacity-0 group-hover:opacity-100"
                aria-label="Remover apontamento"
                onClick={async () => {
                  await removerApontamento(a.id);
                  await qc.invalidateQueries();
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}

export function PainelGit({ projeto: p, podeEditar }: { projeto: Projeto; podeEditar: boolean }) {
  const qc = useQueryClient();
  const [carregar, setCarregar] = useState(false);
  const branch = p.codigo ? nomeDeBranch(p.codigo, p.titulo) : null;
  const temRepo = !!repoDoLink(p.repositorio);
  const prQ = useQuery({
    queryKey: ["prs", p.id, p.repositorio],
    queryFn: () => pullRequestsDoProjeto(p.repositorio!, p.codigo!),
    enabled: carregar && temRepo && !!p.codigo,
    retry: false,
  });
  const sugestao = etapaSugerida(prQ.data ?? []);
  const listaAtual = p.card?.list?.nome ?? "";
  const jaEsta =
    sugestao === "concluido" ? listaKanbanEhConcluida(listaAtual) : sugestao === "revisao" ? /revis|qa|homolog/i.test(listaAtual) : true;

  return (
    <Secao titulo={<span className="flex items-center gap-1.5"><GitBranch className="h-4 w-4" /> Git</span>}>
      {branch && (
        <div className="mb-3">
          <p className="mb-1 text-xs text-muted-foreground">Branch no padrão do time (o código {p.codigo} liga o PR ao projeto):</p>
          <button
            className="flex w-full items-center gap-2 rounded-md border border-gray-800 bg-black px-2 py-1.5 text-left font-mono text-xs hover:border-gray-600"
            onClick={() => {
              void navigator.clipboard.writeText(branch);
              toast.success("Nome da branch copiado");
            }}
          >
            <span className="flex-1 truncate">{branch}</span>
            <Copy className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </div>
      )}
      {!temRepo ? (
        <p className="text-sm text-muted-foreground">Informe um repositório do GitHub em “Editar” para acompanhar os pull requests.</p>
      ) : !carregar ? (
        <Button size="sm" variant="outline" onClick={() => setCarregar(true)}>
          <GitPullRequest /> Buscar pull requests
        </Button>
      ) : prQ.isLoading ? (
        <p className="text-sm text-muted-foreground">Consultando o GitHub…</p>
      ) : prQ.error ? (
        <p className="text-sm text-red-400">{(prQ.error as Error).message}</p>
      ) : (
        <>
          {(prQ.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum PR com “{p.codigo}” no título ou na branch.</p>
          ) : (
            <ul className="space-y-1.5">
              {prQ.data!.map((pr) => (
                <li key={pr.numero}>
                  <a href={pr.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md p-1.5 text-sm hover:bg-gray-800/40">
                    {pr.estado === "mesclado" ? (
                      <GitMerge className="h-4 w-4 text-violet-400" />
                    ) : (
                      <GitPullRequest className={cn("h-4 w-4", pr.estado === "aberto" ? "text-emerald-400" : "text-gray-500")} />
                    )}
                    <span className="flex-1 truncate">#{pr.numero} {pr.titulo}</span>
                    <span className="text-[11px] text-muted-foreground">{pr.estado}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => prQ.refetch()}>
              <RefreshCw /> Atualizar
            </Button>
            {podeEditar && sugestao && p.card_id && !jaEsta && (
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    const nome = await moverCartaoDoProjeto(p, sugestao);
                    toast.success(`Cartão movido para “${nome}”`);
                    await qc.invalidateQueries();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Erro");
                  }
                }}
              >
                Mover cartão para {sugestao === "concluido" ? "Concluído" : "Revisão"}
              </Button>
            )}
          </div>
        </>
      )}
    </Secao>
  );
}

export function PainelSolicitante({ projeto: p }: { projeto: Projeto }) {
  const mailto = mailtoSolicitante(p);
  if (!p.solicitante && !p.area) return null;
  return (
    <Secao titulo="Solicitante">
      <p className="text-sm font-medium">{p.solicitante ?? "—"}</p>
      {p.area && <p className="text-xs text-muted-foreground">Área: {p.area}</p>}
      {mailto ? (
        <Button asChild size="sm" variant="outline" className="mt-3">
          <a href={mailto}>
            <Mail /> Avisar sobre o status
          </a>
        </Button>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Cadastre o e-mail para enviar atualizações.</p>
      )}
    </Secao>
  );
}

export function PainelLigacoes({ projeto: p }: { projeto: Projeto }) {
  const sQ = useQuery({ queryKey: ["sistemas"], queryFn: listarSistemas });
  const dQ = useQuery({ queryKey: ["decisoes"], queryFn: listarDecisoes });
  const sistemas = (sQ.data ?? []).filter((s) => p.sistema_ids?.includes(s.id));
  const decisoes = (dQ.data ?? []).filter((d) => d.projeto_id === p.id);
  return (
    <Secao
      titulo="Sistemas e decisões"
      acao={
        <Link to={`/decisoes?nova=1&projeto=${p.id}`} className="text-xs font-medium text-white/70 hover:text-white">
          Registrar decisão
        </Link>
      }
    >
      {sistemas.length === 0 && decisoes.length === 0 && (
        <p className="text-sm text-muted-foreground">Nenhum sistema ou decisão técnica ligada.</p>
      )}
      {sistemas.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {sistemas.map((s) => (
            <Link key={s.id} to={`/sistemas/${s.id}`} className="rounded-md border border-gray-800 px-2 py-1 text-xs hover:border-gray-600">
              {s.sigla ?? s.nome}
            </Link>
          ))}
        </div>
      )}
      <ul className="space-y-1">
        {decisoes.map((d) => (
          <li key={d.id}>
            <Link to={`/decisoes/${d.id}`} className="flex items-center gap-2 rounded p-1 text-sm hover:bg-gray-800/40">
              <span className="font-mono text-xs text-muted-foreground">{codigoAdr(d.numero)}</span>
              <span className="flex-1 truncate">{d.titulo}</span>
              <StatusPill {...STATUS_DECISAO[d.status]} />
            </Link>
          </li>
        ))}
      </ul>
      {p.repositorio && (
        <a href={p.repositorio} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-white">
          <ExternalLink className="h-3 w-3" /> repositório
        </a>
      )}
    </Secao>
  );
}
