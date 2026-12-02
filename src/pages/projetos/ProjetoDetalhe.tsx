import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpenText, ExternalLink, FolderKanban, Lightbulb, ListOrdered, Pause, Pencil, Play, Rocket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  atualizarProjeto,
  buscarProjeto,
  excluirProjeto,
  iniciarDesenvolvimento,
  listarProjetos,
  PRIORIDADE,
  STATUS_PROJETO,
  pontuacao,
} from "@/services/projetosService";
import { listarAulas } from "@/services/conteudoService";
import { PageHeader, PageShell, LoadingSkeleton } from "@/components/shell";
import { PessoaAvatar, Secao, StatusPill, Tags, dataCurta } from "@/components/common";
import { Button } from "@/components/ui/button";
import { RichTextContent } from "@/components/kanban/RichTextContent";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import NaoEncontrado from "@/pages/NaoEncontrado";
import { ProjetoForm } from "./ProjetoForm";
import { PainelGit, PainelHoras, PainelLigacoes, PainelMarcos, PainelPronto, PainelSolicitante } from "./PaineisProjeto";

export default function ProjetoDetalhe() {
  const { id = "" } = useParams();
  const { isCoordenador, profile } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editando, setEditando] = useState(false);
  const q = useQuery({ queryKey: ["projeto", id], queryFn: () => buscarProjeto(id) });
  const filaQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos });
  const aulasQ = useQuery({ queryKey: ["aulas"], queryFn: listarAulas });

  if (q.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;
  const p = q.data;
  if (!p) return <NaoEncontrado />;

  const podeEditar = isCoordenador || p.responsavel_id === profile?.id;
  const posicaoFila = (filaQ.data ?? []).filter((x) => x.status !== "entregue").findIndex((x) => x.id === p.id) + 1;
  const aulas = (aulasQ.data ?? []).filter((a) => a.projeto_id === p.id);
  const recarregar = () => qc.invalidateQueries();

  const iniciar = async () => {
    try {
      const { boardId, cardId } = await iniciarDesenvolvimento(p.id);
      await recarregar();
      toast.success("Cartão criado no quadro de Desenvolvimento");
      navigate(`/quadros/board/${boardId}?card=${cardId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao iniciar");
    }
  };

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/projetos", [{ label: p.titulo }])}
          icon={<ListOrdered />}
          title={p.titulo}
          description={
            <span className="flex flex-wrap items-center gap-2">
              {p.codigo && <span className="rounded border border-gray-700 px-1.5 font-mono text-[11px] text-gray-300">{p.codigo}</span>}
              <StatusPill {...STATUS_PROJETO[p.status]} />
              <StatusPill {...PRIORIDADE[p.prioridade]} />
              <span title="(valor × urgência) ÷ esforço">pontuação {pontuacao(p)}</span>
              {posicaoFila > 0 && <span>· #{posicaoFila} na fila</span>}
            </span>
          }
          secondaryActions={
            <>
              {podeEditar && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditando(true)}>
                  <Pencil className="h-4 w-4" /> Editar
                </Button>
              )}
              {isCoordenador && p.status === "desenvolvimento" && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={async () => { await atualizarProjeto(p.id, { status: "pausado" }); await recarregar(); }}>
                  <Pause className="h-4 w-4" /> Pausar
                </Button>
              )}
              {isCoordenador && p.status === "pausado" && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={async () => { await atualizarProjeto(p.id, { status: p.card_id ? "desenvolvimento" : "fila" }); await recarregar(); }}>
                  <Play className="h-4 w-4" /> Retomar
                </Button>
              )}
              {isCoordenador && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-destructive"
                  onClick={async () => {
                    if (!(await confirmar(`Excluir o projeto "${p.titulo}" da fila? O cartão no quadro (se houver) continua lá.`))) return;
                    await excluirProjeto(p.id);
                    await recarregar();
                    navigate("/projetos");
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </>
          }
          primaryAction={
            p.card_id && p.board_id ? (
              <Button asChild className="gap-1.5">
                <Link to={`/quadros/board/${p.board_id}?card=${p.card_id}`}>
                  <FolderKanban className="h-4 w-4" /> Abrir no quadro
                </Link>
              </Button>
            ) : podeEditar && p.status !== "entregue" ? (
              <Button className="gap-1.5" onClick={iniciar}>
                <Rocket className="h-4 w-4" /> Iniciar desenvolvimento
              </Button>
            ) : undefined
          }
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Secao titulo="Escopo e documentação">
            {p.descricao ? (
              <RichTextContent value={p.descricao} className="rich-text-content text-sm" />
            ) : (
              <p className="text-sm text-muted-foreground">Sem documentação ainda. Use “Editar” para registrar escopo, decisões e critérios de aceite.</p>
            )}
          </Secao>
          <div className="grid gap-6 md:grid-cols-2">
            <PainelPronto projeto={p} podeEditar={podeEditar} />
            <PainelMarcos projeto={p} podeEditar={podeEditar} />
          </div>
          <PainelHoras projeto={p} />
          <Secao
            titulo={<span className="flex items-center gap-1.5"><BookOpenText className="h-4 w-4" /> Conteúdos relacionados</span>}
            acao={
              <Link to="/conteudo" className="text-xs font-medium text-primary hover:underline">
                Publicar conteúdo
              </Link>
            }
          >
            {aulas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma gravação ou material ligado a este projeto.</p>
            ) : (
              <ul className="space-y-1">
                {aulas.map((a) => (
                  <li key={a.id}>
                    <Link to={`/conteudo/aula/${a.id}`} className="flex items-center gap-2 rounded p-1.5 text-sm hover:bg-accent">
                      <span>{a.trilha?.icone}</span> {a.titulo}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Secao>
        </div>
        <div className="space-y-6">
          <Secao titulo="Detalhes">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Responsável</dt>
                <dd className="mt-1 flex items-center gap-2">
                  {p.responsavel ? (
                    <>
                      <PessoaAvatar id={p.responsavel.id} nome={p.responsavel.nome} className="h-6 w-6" /> {p.responsavel.nome}
                    </>
                  ) : (
                    <span className="italic text-muted-foreground">a definir</span>
                  )}
                </dd>
              </div>
              <Item label="Previsão de entrega" valor={p.previsao ? dataCurta(p.previsao) : "—"} />
              <Item label="Iniciado em" valor={p.iniciado_em ? dataCurta(p.iniciado_em) : "—"} />
              {p.entregue_em && <Item label="Entregue em" valor={dataCurta(p.entregue_em)} />}
              {p.card?.list && <Item label="Etapa no quadro" valor={p.card.list.nome} />}
              {p.repositorio && (
                <div>
                  <dt className="text-xs text-muted-foreground">Repositório</dt>
                  <dd>
                    <a href={p.repositorio} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:underline">
                      <ExternalLink className="h-3.5 w-3.5" /> abrir
                    </a>
                  </dd>
                </div>
              )}
              {p.tags?.length > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">Tags</dt>
                  <dd className="mt-1"><Tags tags={p.tags} /></dd>
                </div>
              )}
            </dl>
          </Secao>
          <PainelSolicitante projeto={p} />
          <PainelGit projeto={p} podeEditar={podeEditar} />
          <PainelLigacoes projeto={p} />
          {p.ideia && (
            <Secao titulo="Origem">
              <Link to={`/ideias/${p.ideia.id}`} className="flex items-center gap-2 text-sm text-primary hover:underline">
                <Lightbulb className="h-4 w-4 text-amber-500" /> {p.ideia.titulo}
              </Link>
              <p className="mt-1 text-xs text-muted-foreground">Veja o problema original, os pareceres e quem aprovou.</p>
            </Secao>
          )}
        </div>
      </div>

      <ProjetoForm
        open={editando}
        onOpenChange={setEditando}
        inicial={p}
        onSalvar={async (c) => {
          await atualizarProjeto(p.id, c);
          await recarregar();
          toast.success("Projeto atualizado");
        }}
      />
    </PageShell>
  );
}

function Item({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{valor}</dd>
    </div>
  );
}
