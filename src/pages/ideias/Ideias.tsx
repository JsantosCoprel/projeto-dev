import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, Lightbulb, List, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { criarIdeia, listarIdeias, STATUS_IDEIA, ESFORCO_LABEL, type Ideia, type StatusIdeia } from "@/services/ideiasService";
import { listarEtapas, podeDecidir, type Etapa } from "@/services/workflowService";
import { PageHeader, PageShell, EmptyState } from "@/components/shell";
import { PessoaAvatar, StatusPill, Tags, tempoRelativo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { IdeiaForm } from "./IdeiaForm";

type Visao = "lista" | "fluxo";
const FILTROS: { id: StatusIdeia | "todas" | "minhas" | "decidir"; label: string }[] = [
  { id: "todas", label: "Todas" },
  { id: "decidir", label: "Aguardando minha decisão" },
  { id: "minhas", label: "Minhas" },
  { id: "em_aprovacao", label: "Em aprovação" },
  { id: "devolvida", label: "Devolvidas" },
  { id: "aprovada", label: "Aprovadas" },
  { id: "reprovada", label: "Reprovadas" },
  { id: "rascunho", label: "Rascunhos" },
];

export default function Ideias() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]["id"]>("todas");
  const [visao, setVisao] = useState<Visao>("fluxo");
  const formAberto = params.get("nova") === "1";

  const ideiasQ = useQuery({ queryKey: ["ideias"], queryFn: listarIdeias });
  const etapasQ = useQuery({ queryKey: ["etapas"], queryFn: listarEtapas });
  const etapas = etapasQ.data ?? [];

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (ideiasQ.data ?? []).filter((i) => {
      // rascunho só aparece para o autor
      if (i.status === "rascunho" && i.autor_id !== profile?.id) return false;
      if (filtro === "minhas" && i.autor_id !== profile?.id) return false;
      if (filtro === "decidir") {
        const et = etapas.find((e) => e.id === i.etapa_id);
        if (i.status !== "em_aprovacao" || !podeDecidir(et, profile) || i.autor_id === profile?.id) return false;
      } else if (filtro !== "todas" && filtro !== "minhas" && i.status !== filtro) return false;
      if (!termo) return true;
      return [i.titulo, i.problema, i.proposta, i.autor?.nome, ...(i.tags ?? []), ...(i.areas ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(termo);
    });
  }, [ideiasQ.data, busca, filtro, etapas, profile]);

  const abrirForm = (o: boolean) => {
    if (o) params.set("nova", "1");
    else params.delete("nova");
    setParams(params, { replace: true });
  };

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/ideias")}
          icon={<Lightbulb />}
          title="Ideias"
          description="Qualquer pessoa propõe. A ideia passa pelas etapas de aprovação configuradas e, aprovada, entra na fila de projetos."
          primaryAction={
            <Button className="gap-1.5" onClick={() => abrirForm(true)}>
              <Plus className="h-4 w-4" /> Nova ideia
            </Button>
          }
        />
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar ideias, tags, autor…" className="pl-8" />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFiltro(f.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium",
                filtro === f.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex rounded-lg border p-0.5">
          <button onClick={() => setVisao("fluxo")} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", visao === "fluxo" && "bg-accent font-semibold")}>
            <LayoutGrid className="h-3.5 w-3.5" /> Por etapa
          </button>
          <button onClick={() => setVisao("lista")} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", visao === "lista" && "bg-accent font-semibold")}>
            <List className="h-3.5 w-3.5" /> Lista
          </button>
        </div>
      </div>

      <div className="mt-5">
        {filtradas.length === 0 && !ideiasQ.isLoading ? (
          <EmptyState icon={<Lightbulb />} title="Nenhuma ideia aqui" description="Ajuste os filtros ou proponha uma nova ideia." />
        ) : visao === "lista" ? (
          <div className="grid gap-3 md:grid-cols-2">
            {filtradas.map((i) => (
              <IdeiaCard key={i.id} ideia={i} etapas={etapas} />
            ))}
          </div>
        ) : (
          <VisaoFluxo ideias={filtradas} etapas={etapas} />
        )}
      </div>

      <IdeiaForm
        open={formAberto}
        onOpenChange={abrirForm}
        onSalvar={async (input, enviar) => {
          const nova = await criarIdeia(input, enviar);
          await qc.invalidateQueries();
          toast.success(enviar ? "Ideia enviada para aprovação" : "Rascunho salvo");
          // depois que o formulário fecha (ele limpa o ?nova=1 da URL)
          setTimeout(() => navigate(`/ideias/${nova.id}`), 0);
        }}
      />
    </PageShell>
  );
}

function VisaoFluxo({ ideias, etapas }: { ideias: Ideia[]; etapas: Etapa[] }) {
  const colunas: { id: string; titulo: string; cor: string; itens: Ideia[]; desc?: string }[] = [
    { id: "rascunho", titulo: "Rascunhos", cor: "#94a3b8", itens: ideias.filter((i) => i.status === "rascunho") },
    ...etapas.map((e) => ({
      id: e.id,
      titulo: e.nome,
      cor: e.cor,
      desc: e.descricao ?? undefined,
      itens: ideias.filter((i) => (i.status === "em_aprovacao" || i.status === "devolvida") && i.etapa_id === e.id),
    })),
    { id: "aprovada", titulo: "Aprovadas → fila", cor: "#30a46c", itens: ideias.filter((i) => i.status === "aprovada") },
    { id: "reprovada", titulo: "Reprovadas", cor: "#e5484d", itens: ideias.filter((i) => i.status === "reprovada") },
  ];
  return (
    <div className="flex gap-3 overflow-x-auto pb-4">
      {colunas.map((c) => (
        <div key={c.id} className="flex w-72 shrink-0 flex-col rounded-xl bg-muted/60 p-2">
          <div className="mb-2 px-1">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} />
              <h3 className="text-sm font-semibold">{c.titulo}</h3>
              <span className="ml-auto rounded-full bg-background px-2 text-xs text-muted-foreground">{c.itens.length}</span>
            </div>
            {c.desc && <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{c.desc}</p>}
          </div>
          <div className="flex flex-col gap-2">
            {c.itens.map((i) => (
              <IdeiaCard key={i.id} ideia={i} etapas={etapas} compacto />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function IdeiaCard({ ideia: i, etapas, compacto }: { ideia: Ideia; etapas: Etapa[]; compacto?: boolean }) {
  const etapa = etapas.find((e) => e.id === i.etapa_id);
  return (
    <Link
      to={`/ideias/${i.id}`}
      className="block rounded-lg border bg-card p-3 shadow-sm transition-colors hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold leading-snug">{i.titulo}</p>
        {!compacto && <StatusPill {...STATUS_IDEIA[i.status]} className="shrink-0" />}
      </div>
      {!compacto && i.problema && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{i.problema}</p>}
      {compacto && i.status === "devolvida" && <StatusPill {...STATUS_IDEIA.devolvida} className="mt-1" />}
      <Tags tags={i.tags} className="mt-2" />
      <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
        <PessoaAvatar id={i.autor_id} nome={i.autor?.nome} className="h-5 w-5 text-[9px]" />
        <span className="truncate">{i.autor?.nome}</span>
        <span>·</span>
        <span>{ESFORCO_LABEL[i.esforco].split(" ·")[0]}</span>
        <span className="ml-auto">{tempoRelativo(i.updated_at)}</span>
      </div>
      {!compacto && etapa && i.status === "em_aprovacao" && (
        <p className="mt-2 text-[11px] font-medium" style={{ color: etapa.cor }}>
          ● {etapa.nome}
        </p>
      )}
    </Link>
  );
}
