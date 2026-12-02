import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpenText, CheckCircle2, FolderKanban, Lightbulb, ListOrdered, Plus, Settings } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { listarAtividades, type Modulo } from "@/services/atividadesService";
import { listarIdeias, STATUS_IDEIA } from "@/services/ideiasService";
import { listarEtapas, podeDecidir } from "@/services/workflowService";
import { listarProjetos, PRIORIDADE, STATUS_PROJETO } from "@/services/projetosService";
import { listarAulas } from "@/services/conteudoService";
import { PageShell, PageHeader } from "@/components/shell";
import { PessoaAvatar, Secao, StatusPill, dataCurta, tempoRelativo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MODULO_ICONE: Record<Modulo, typeof Lightbulb> = {
  ideias: Lightbulb,
  projetos: ListOrdered,
  kanban: FolderKanban,
  conteudo: BookOpenText,
  config: Settings,
};
const MODULO_COR: Record<Modulo, string> = {
  ideias: "bg-amber-500/15 text-amber-300",
  projetos: "bg-blue-500/15 text-blue-300",
  kanban: "bg-violet-500/15 text-violet-300",
  conteudo: "bg-emerald-500/15 text-emerald-300",
  config: "bg-gray-800 text-gray-300",
};

export default function Inicio() {
  const { profile } = useAuth();
  const [filtro, setFiltro] = useState<Modulo | null>(null);
  const atividadesQ = useQuery({ queryKey: ["atividades", filtro], queryFn: () => listarAtividades({ modulo: filtro, limit: 60 }) });
  const ideiasQ = useQuery({ queryKey: ["ideias"], queryFn: listarIdeias });
  const etapasQ = useQuery({ queryKey: ["etapas"], queryFn: listarEtapas });
  const projetosQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos });
  const aulasQ = useQuery({ queryKey: ["aulas"], queryFn: listarAulas });

  const etapas = etapasQ.data ?? [];
  const ideias = ideiasQ.data ?? [];
  const projetos = projetosQ.data ?? [];

  const aguardandoMim = useMemo(
    () =>
      ideias.filter(
        (i) =>
          i.status === "em_aprovacao" &&
          podeDecidir(
            etapas.find((e) => e.id === i.etapa_id),
            profile,
          ) &&
          !(i.aprovacoes_etapa ?? []).includes(profile?.id ?? "") &&
          i.autor_id !== profile?.id,
      ),
    [ideias, etapas, profile],
  );
  const minhasDevolvidas = ideias.filter((i) => i.status === "devolvida" && i.autor_id === profile?.id);
  const meusProjetos = projetos.filter((p) => p.responsavel_id === profile?.id && p.status !== "entregue");
  const proximosFila = projetos.filter((p) => p.status === "fila").slice(0, 5);

  const kpis = [
    { label: "Ideias em aprovação", valor: ideias.filter((i) => i.status === "em_aprovacao").length, to: "/ideias", icon: Lightbulb },
    { label: "Projetos na fila", valor: projetos.filter((p) => p.status === "fila").length, to: "/projetos", icon: ListOrdered },
    { label: "Em desenvolvimento", valor: projetos.filter((p) => p.status === "desenvolvimento").length, to: "/projetos", icon: FolderKanban },
    { label: "Entregues", valor: projetos.filter((p) => p.status === "entregue").length, to: "/projetos", icon: CheckCircle2 },
  ];

  return (
    <PageShell
      header={
        <PageHeader
          title={`Olá, ${profile?.nome.split(" ")[0] ?? ""}`}
          description="Tudo o que está acontecendo no time de desenvolvimento: ideias, aprovações, projetos e conteúdos."
          primaryAction={
            <Button asChild className="gap-1.5">
              <Link to="/ideias?nova=1">
                <Plus className="h-4 w-4" /> Nova ideia
              </Link>
            </Button>
          }
        />
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <Link
            key={k.label}
            to={k.to}
            className="group rounded-xl border border-gray-800/60 bg-gray-900/30 p-4 transition-colors hover:border-gray-700"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
              <k.icon className="h-4 w-4 text-gray-500" />
            </div>
            <p className="text-gradient mt-2 text-4xl font-medium">{k.valor}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {(aguardandoMim.length > 0 || minhasDevolvidas.length > 0) && (
            <Secao titulo="Precisa de você" className="border-coprel-lime/60 bg-coprel-lime/5">
              <ul className="divide-y">
                {aguardandoMim.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                    <Link to={`/ideias/${i.id}`} className="min-w-0 hover:underline">
                      <p className="truncate text-sm font-medium">{i.titulo}</p>
                      <p className="text-xs text-muted-foreground">
                        Aguardando sua decisão em <b>{etapas.find((e) => e.id === i.etapa_id)?.nome}</b>
                      </p>
                    </Link>
                    <Button asChild size="sm" variant="secondary">
                      <Link to={`/ideias/${i.id}`}>Decidir</Link>
                    </Button>
                  </li>
                ))}
                {minhasDevolvidas.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                    <Link to={`/ideias/${i.id}`} className="min-w-0 hover:underline">
                      <p className="truncate text-sm font-medium">{i.titulo}</p>
                      <p className="text-xs text-muted-foreground">Sua ideia voltou para ajuste</p>
                    </Link>
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/ideias/${i.id}`}>Ajustar</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          <Secao
            titulo="Mural do time"
            acao={
              <div className="flex flex-wrap gap-1">
                {([null, "ideias", "projetos", "conteudo"] as (Modulo | null)[]).map((m) => (
                  <button
                    key={m ?? "todos"}
                    onClick={() => setFiltro(m)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium",
                      filtro === m ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent",
                    )}
                  >
                    {m === null ? "Tudo" : m === "ideias" ? "Ideias" : m === "projetos" ? "Projetos" : "Conteúdo"}
                  </button>
                ))}
              </div>
            }
          >
            <ol className="relative space-y-4 border-l border-border pl-5">
              {(atividadesQ.data ?? []).map((a) => {
                const Icon = MODULO_ICONE[a.modulo] ?? Lightbulb;
                return (
                  <li key={a.id} className="relative">
                    <span
                      className={cn(
                        "absolute -left-[31px] top-0 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-card",
                        MODULO_COR[a.modulo],
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        {a.link ? (
                          <Link to={a.link} className="text-sm font-medium hover:underline">
                            {a.titulo}
                          </Link>
                        ) : (
                          <p className="text-sm font-medium">{a.titulo}</p>
                        )}
                        {a.descricao && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">“{a.descricao}”</p>}
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {a.autor?.nome ?? "Sistema"} · {tempoRelativo(a.created_at)}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
              {atividadesQ.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma atividade ainda.</p>}
            </ol>
          </Secao>
        </div>

        <div className="space-y-6">
          <Secao titulo="Meus projetos">
            {meusProjetos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum projeto sob sua responsabilidade.</p>
            ) : (
              <ul className="space-y-2">
                {meusProjetos.map((p) => (
                  <li key={p.id}>
                    <Link to={`/projetos/${p.id}`} className="block rounded-lg border p-2.5 hover:bg-accent">
                      <p className="text-sm font-medium">{p.titulo}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <StatusPill {...STATUS_PROJETO[p.status]} />
                        {p.previsao && <span className="text-[11px] text-muted-foreground">até {dataCurta(p.previsao)}</span>}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Secao>

          <Secao
            titulo="Próximos da fila"
            acao={
              <Link to="/projetos" className="text-xs font-medium text-primary hover:underline">
                Ver fila
              </Link>
            }
          >
            <ol className="space-y-2">
              {proximosFila.map((p, i) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <Link to={`/projetos/${p.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                    {p.titulo}
                  </Link>
                  <StatusPill {...PRIORIDADE[p.prioridade]} />
                </li>
              ))}
              {proximosFila.length === 0 && <p className="text-sm text-muted-foreground">Fila vazia.</p>}
            </ol>
          </Secao>

          <Secao
            titulo="Últimos conteúdos"
            acao={
              <Link to="/conteudo" className="text-xs font-medium text-primary hover:underline">
                Ver tudo
              </Link>
            }
          >
            <ul className="space-y-2">
              {[...(aulasQ.data ?? [])]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .slice(0, 4)
                .map((a) => (
                  <li key={a.id}>
                    <Link to={`/conteudo/aula/${a.id}`} className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-accent">
                      <span className="text-lg">{a.trilha?.icone}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{a.titulo}</p>
                        <p className="text-[11px] text-muted-foreground">{a.trilha?.titulo}</p>
                      </div>
                    </Link>
                  </li>
                ))}
            </ul>
          </Secao>

          <Secao titulo="Ideias recentes">
            <ul className="space-y-2">
              {ideias.slice(0, 5).map((i) => (
                <li key={i.id} className="flex items-center gap-2">
                  <PessoaAvatar id={i.autor_id} nome={i.autor?.nome} className="h-6 w-6" />
                  <Link to={`/ideias/${i.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                    {i.titulo}
                  </Link>
                  <StatusPill {...STATUS_IDEIA[i.status]} />
                </li>
              ))}
            </ul>
          </Secao>
        </div>
      </div>
    </PageShell>
  );
}
