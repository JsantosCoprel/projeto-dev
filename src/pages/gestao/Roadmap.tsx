import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Map as MapIcon } from "lucide-react";
import { listarMarcos, listarProjetos, STATUS_PROJETO, type Projeto, type StatusProjeto } from "@/services/projetosService";
import { LoadingSkeleton, PageHeader, PageShell, EmptyState } from "@/components/shell";
import { dataCurta } from "@/components/common";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";

const DIA = 86400000;
const MESES_ANTES = 2;
const MESES_DEPOIS = 10;

const ESTILO: Record<StatusProjeto, string> = {
  desenvolvimento: "bg-white",
  fila: "border border-dashed border-gray-500 bg-gray-800/40",
  pausado: "border border-amber-400/70 bg-amber-400/20",
  entregue: "bg-gray-600",
};

export default function Roadmap() {
  const pQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos });
  const mQ = useQuery({ queryKey: ["marcos"], queryFn: () => listarMarcos() });
  const [mostrarEntregues, setMostrarEntregues] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  if (pQ.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;

  const hoje = new Date();
  const inicio = new Date(hoje.getFullYear(), hoje.getMonth() - MESES_ANTES, 1);
  const fim = new Date(hoje.getFullYear(), hoje.getMonth() + MESES_DEPOIS + 1, 1);
  const total = fim.getTime() - inicio.getTime();
  const pos = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - inicio.getTime()) / total) * 100));
  const meses = Array.from({ length: MESES_ANTES + MESES_DEPOIS + 1 }, (_, i) => new Date(inicio.getFullYear(), inicio.getMonth() + i, 1));

  // Projetos na fila sem data começam depois dos que estão em andamento, na ordem da fila.
  let cursorFila = new Date(hoje.getTime() + 7 * DIA);
  const barras = (pQ.data ?? [])
    .filter((p) => mostrarEntregues || p.status !== "entregue")
    .filter((p) => p.status !== "entregue" || (p.entregue_em && new Date(p.entregue_em) >= inicio))
    .map((p) => {
      let ini: Date;
      let fimP: Date;
      if (p.status === "fila" && !p.iniciado_em) {
        ini = cursorFila;
        fimP = p.previsao ? new Date(`${p.previsao}T12:00:00`) : new Date(ini.getTime() + 30 * DIA);
        if (fimP <= ini) fimP = new Date(ini.getTime() + 14 * DIA);
        cursorFila = new Date(ini.getTime() + 14 * DIA);
      } else {
        ini = new Date(p.iniciado_em ?? p.created_at);
        fimP = p.entregue_em
          ? new Date(p.entregue_em)
          : p.previsao
            ? new Date(`${p.previsao}T12:00:00`)
            : new Date(Math.max(hoje.getTime(), ini.getTime()) + 30 * DIA);
      }
      return { p, ini, fim: fimP, estimado: !p.previsao };
    });

  const trimestres = meses.filter((m) => m.getMonth() % 3 === 0);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/roadmap")}
          icon={<MapIcon />}
          title="Roadmap"
          description="Linha do tempo dos projetos por trimestre. Barras pontilhadas ainda estão na fila; sem previsão, a duração é estimada."
          secondaryActions={
            <label className="flex items-center gap-2 text-sm text-gray-400">
              <input type="checkbox" checked={mostrarEntregues} onChange={(e) => setMostrarEntregues(e.target.checked)} />
              Mostrar entregues
            </label>
          }
        />
      }
    >
      {barras.length === 0 ? (
        <EmptyState icon={<MapIcon />} title="Nada no período" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-800/60 bg-gray-900/20 p-4">
          <div className="min-w-[900px]">
            {/* legenda */}
            <div className="mb-4 flex flex-wrap gap-4 text-xs text-gray-400">
              {(["desenvolvimento", "fila", "pausado", "entregue"] as StatusProjeto[]).map((s) => (
                <span key={s} className="flex items-center gap-1.5">
                  <span className={cn("inline-block h-2.5 w-5 rounded-sm", ESTILO[s])} />
                  {STATUS_PROJETO[s].label}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rotate-45 bg-coprel-lime" /> Marco
              </span>
            </div>

            {/* cabeçalho de meses */}
            <div className="grid grid-cols-[16rem_1fr]">
              <div />
              <div className="relative h-10 border-b border-gray-800">
                {trimestres.map((t) => (
                  <span key={t.toISOString()} className="absolute top-0 text-[11px] font-medium text-gray-300" style={{ left: `${pos(t)}%` }}>
                    T{Math.floor(t.getMonth() / 3) + 1}/{String(t.getFullYear()).slice(2)}
                  </span>
                ))}
                {meses.map((m) => (
                  <span key={m.toISOString()} className="absolute bottom-1 text-[10px] text-gray-600" style={{ left: `${pos(m)}%` }}>
                    {m.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
                  </span>
                ))}
              </div>
            </div>

            {barras.map(({ p, ini, fim: f, estimado }) => (
              <Linha
                key={p.id}
                p={p}
                esquerda={pos(ini)}
                largura={Math.max(0.8, pos(f) - pos(ini))}
                estimado={estimado}
                periodo={`${dataCurta(ini.toISOString())} → ${dataCurta(f.toISOString())}${estimado ? " (estimado)" : ""}`}
                marcos={(mQ.data ?? []).filter((m) => m.projeto_id === p.id && m.data_prevista).map((m) => ({ ...m, left: pos(new Date(`${m.data_prevista}T12:00:00`)) }))}
                hoje={pos(hoje)}
                meses={meses.map(pos)}
                ativo={hover === p.id}
                onHover={(on) => setHover(on ? p.id : null)}
              />
            ))}
          </div>
        </div>
      )}
    </PageShell>
  );
}

function Linha({
  p,
  esquerda,
  largura,
  estimado,
  periodo,
  marcos,
  hoje,
  meses,
  ativo,
  onHover,
}: {
  p: Projeto;
  esquerda: number;
  largura: number;
  estimado: boolean;
  periodo: string;
  marcos: { id: string; titulo: string; left: number; data_real: string | null }[];
  hoje: number;
  meses: number[];
  ativo: boolean;
  onHover: (on: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-[16rem_1fr] items-center" onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <Link to={`/projetos/${p.id}`} className="truncate py-2.5 pr-3 text-sm hover:underline">
        <span className="mr-1.5 font-mono text-[11px] text-gray-500">{p.codigo}</span>
        {p.titulo}
      </Link>
      <div className="relative h-10">
        {meses.map((m) => (
          <span key={m} className="absolute inset-y-0 w-px bg-gray-800/50" style={{ left: `${m}%` }} />
        ))}
        <span className="absolute inset-y-0 w-px bg-coprel-lime/60" style={{ left: `${hoje}%` }} />
        <div
          className={cn("absolute top-1/2 h-3 -translate-y-1/2 rounded", ESTILO[p.status], estimado && p.status !== "fila" && "opacity-70")}
          style={{ left: `${esquerda}%`, width: `${largura}%` }}
        />
        {marcos.map((m) => (
          <span
            key={m.id}
            title={`${m.titulo}${m.data_real ? " (entregue)" : ""}`}
            className={cn("absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ring-2 ring-black", m.data_real ? "bg-coprel-lime" : "bg-gray-300")}
            style={{ left: `${m.left}%` }}
          />
        ))}
        {ativo && (
          <div
            className="absolute top-full z-10 mt-0.5 whitespace-nowrap rounded-md border border-gray-700 bg-black px-2 py-1 text-xs"
            style={{ left: `${Math.min(esquerda, 70)}%` }}
          >
            {STATUS_PROJETO[p.status].label} · {periodo}
            {p.responsavel ? ` · ${p.responsavel.nome}` : ""}
          </div>
        )}
      </div>
    </div>
  );
}
