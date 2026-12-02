import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowDownWideNarrow, CalendarDays, CheckCircle2, ChevronDown, FolderKanban, GripVertical, Lightbulb, ListOrdered, Plus } from "lucide-react";
import { confirmar } from "@/components/shell/confirmar";
import { listaKanbanEhConcluida } from "@/lib/kanban-card";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  criarProjeto,
  listarProjetos,
  moverNaFila,
  ordenarPorPontuacao,
  pontuacao,
  dodPendentes,
  PRIORIDADE,
  STATUS_PROJETO,
  type Projeto,
  type StatusProjeto,
} from "@/services/projetosService";
import { PageHeader, PageShell, EmptyState } from "@/components/shell";
import { PessoaAvatar, StatusPill, Tags, dataCurta } from "@/components/common";
import { Button } from "@/components/ui/button";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { ProjetoForm } from "./ProjetoForm";

export default function Projetos() {
  const { isCoordenador } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos });
  const [ordem, setOrdem] = useState<Projeto[]>([]);
  const [filtro, setFiltro] = useState<StatusProjeto | "ativos">("ativos");
  const [novo, setNovo] = useState(false);
  const [mostrarEntregues, setMostrarEntregues] = useState(false);

  useEffect(() => {
    setOrdem((q.data ?? []).filter((p) => p.status !== "entregue"));
  }, [q.data]);
  const entregues = useMemo(
    () =>
      (q.data ?? [])
        .filter((p) => p.status === "entregue")
        .sort((a, b) => (b.entregue_em ?? "").localeCompare(a.entregue_em ?? "")),
    [q.data],
  );
  const visiveis = filtro === "ativos" ? ordem : ordem.filter((p) => p.status === filtro);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ordem.findIndex((p) => p.id === active.id);
    const to = ordem.findIndex((p) => p.id === over.id);
    const next = arrayMove(ordem, from, to);
    setOrdem(next);
    const before = next[to - 1]?.posicao ?? null;
    const after = next[to + 1]?.posicao ?? null;
    await moverNaFila(String(active.id), before, after);
    await qc.invalidateQueries({ queryKey: ["projetos"] });
    toast.success(`Movido para a posição ${to + 1}`);
  };

  const contagem = (s: StatusProjeto) => (q.data ?? []).filter((p) => p.status === s).length;

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/projetos")}
          icon={<ListOrdered />}
          title="Fila de projetos"
          description={
            isCoordenador
              ? "Ordem oficial de desenvolvimento. Arraste para repriorizar — todo o time vê a mesma fila."
              : "Ordem oficial de desenvolvimento definida pela coordenação. Todo o time vê a mesma fila."
          }
          secondaryActions={
            isCoordenador ? (
              <Button
                variant="outline"
                size="sm"
                title="Reordena a fila pela pontuação (valor × urgência ÷ esforço)"
                onClick={async () => {
                  if (!(await confirmar("Reordenar a fila inteira pela pontuação? A ordem manual atual será substituída.", { confirmarLabel: "Reordenar", destrutivo: false }))) return;
                  await ordenarPorPontuacao(q.data ?? []);
                  await qc.invalidateQueries();
                  toast.success("Fila ordenada pela pontuação");
                }}
              >
                <ArrowDownWideNarrow /> Ordenar por pontuação
              </Button>
            ) : undefined
          }
          primaryAction={
            isCoordenador ? (
              <Button className="gap-1.5" onClick={() => setNovo(true)}>
                <Plus className="h-4 w-4" /> Adicionar projeto
              </Button>
            ) : undefined
          }
        />
      }
    >
      <div className="mb-4 flex flex-wrap gap-1">
        {(
          [
            ["ativos", `Ativos (${ordem.length})`],
            ["fila", `Na fila (${contagem("fila")})`],
            ["desenvolvimento", `Em desenvolvimento (${contagem("desenvolvimento")})`],
            ["pausado", `Pausados (${contagem("pausado")})`],
          ] as [StatusProjeto | "ativos", string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFiltro(id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium",
              filtro === id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {visiveis.length === 0 && !q.isLoading ? (
        <EmptyState icon={<ListOrdered />} title="Nada na fila" description="Ideias aprovadas no fluxo aparecem aqui automaticamente." />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={visiveis.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <ol className="space-y-2">
              {visiveis.map((p) => (
                <LinhaProjeto key={p.id} projeto={p} posicao={ordem.findIndex((x) => x.id === p.id) + 1} arrastavel={isCoordenador && filtro === "ativos"} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      {entregues.length > 0 && (
        <div className="mt-8">
          <button onClick={() => setMostrarEntregues((v) => !v)} className="flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("h-4 w-4 transition-transform", !mostrarEntregues && "-rotate-90")} />
            <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Entregues ({entregues.length})
          </button>
          {mostrarEntregues && (
            <ul className="mt-3 space-y-2">
              {entregues.map((p) => (
                <li key={p.id}>
                  <Link to={`/projetos/${p.id}`} className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2.5 opacity-80 hover:opacity-100">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span className="flex-1 text-sm font-medium">{p.titulo}</span>
                    <span className="text-xs text-muted-foreground">entregue em {dataCurta(p.entregue_em)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ProjetoForm
        open={novo}
        onOpenChange={setNovo}
        onSalvar={async (c) => {
          await criarProjeto(c);
          await qc.invalidateQueries();
          toast.success("Projeto adicionado ao fim da fila");
        }}
      />
    </PageShell>
  );
}

function LinhaProjeto({ projeto: p, posicao, arrastavel }: { projeto: Projeto; posicao: number; arrastavel: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id, disabled: !arrastavel });
  const atrasado = p.previsao && p.status !== "entregue" && new Date(`${p.previsao}T23:59:59`) < new Date();
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-card px-3 py-3 shadow-sm",
        isDragging && "z-10 shadow-lg ring-2 ring-primary/30",
      )}
    >
      {arrastavel && (
        <button {...attributes} {...listeners} className="cursor-grab touch-none text-muted-foreground hover:text-foreground" aria-label="Arrastar para reordenar">
          <GripVertical className="h-5 w-5" />
        </button>
      )}
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {posicao}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {p.codigo && <span className="font-mono text-[11px] text-gray-500">{p.codigo}</span>}
          <Link to={`/projetos/${p.id}`} className="font-medium hover:underline">
            {p.titulo}
          </Link>
          {p.card?.list && listaKanbanEhConcluida(p.card.list.nome) && dodPendentes(p).length > 0 && (
            <span title="Cartão concluído, mas faltam itens da definição de pronto" className="flex items-center gap-1 text-[11px] text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" /> pronto pendente
            </span>
          )}
          {p.ideia && (
            <Link to={`/ideias/${p.ideia.id}`} title="Veio de uma ideia aprovada" className="text-amber-400">
              <Lightbulb className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <StatusPill {...STATUS_PROJETO[p.status]} />
          {p.card?.list && (
            <Link to={`/quadros/board/${p.board_id}?card=${p.card_id}`} className="flex items-center gap-1 hover:text-primary">
              <FolderKanban className="h-3.5 w-3.5" /> {p.card.list.nome}
            </Link>
          )}
          {p.previsao && (
            <span className={cn("flex items-center gap-1", atrasado && "font-semibold text-red-400")}>
              <CalendarDays className="h-3.5 w-3.5" /> {dataCurta(p.previsao)}
            </span>
          )}
          <Tags tags={p.tags} />
        </div>
      </div>
      <div className="hidden w-14 text-right sm:block" title="Pontuação: (valor × urgência) ÷ esforço">
        <p className="text-lg font-medium leading-none">{pontuacao(p)}</p>
        <p className="text-[10px] text-muted-foreground">pontos</p>
      </div>
      <StatusPill {...PRIORIDADE[p.prioridade]} className="hidden sm:inline-flex" />
      <div className="hidden w-36 items-center gap-2 md:flex">
        {p.responsavel ? (
          <>
            <PessoaAvatar id={p.responsavel.id} nome={p.responsavel.nome} className="h-6 w-6" />
            <span className="truncate text-xs">{p.responsavel.nome}</span>
          </>
        ) : (
          <span className="text-xs italic text-muted-foreground">sem responsável</span>
        )}
      </div>
    </li>
  );
}
