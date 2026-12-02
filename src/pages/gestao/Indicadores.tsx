import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Table2 } from "lucide-react";
import { calcularIndicadores } from "@/services/indicadoresService";
import { LoadingSkeleton, PageHeader, PageShell } from "@/components/shell";
import { Secao } from "@/components/common";
import { Progress } from "@/components/ui/progress";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";

const fmtDias = (d: number | null) => (d == null ? "—" : d < 1 ? "< 1 dia" : `${Math.round(d)} dias`);

export default function Indicadores() {
  const q = useQuery({ queryKey: ["indicadores"], queryFn: calcularIndicadores });
  if (q.isLoading || !q.data) return <PageShell><LoadingSkeleton label="Calculando indicadores…" /></PageShell>;
  const i = q.data;
  const totalPrazo = i.noPrazo.noPrazo + i.noPrazo.atrasadas;

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/indicadores")}
          icon={<BarChart3 />}
          title="Indicadores"
          description="Calculados a partir das ideias, projetos e apontamentos do portal. Quanto mais o time registra, mais fiel fica."
        />
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile valor={fmtDias(i.leadTimeIdeiaEntrega)} label="Da ideia à entrega" ajuda="média, projetos entregues" />
        <Tile valor={fmtDias(i.cicloDesenvolvimento)} label="Tempo de desenvolvimento" ajuda="do início à entrega" />
        <Tile
          valor={i.taxaAprovacao == null ? "—" : `${Math.round(i.taxaAprovacao * 100)}%`}
          label="Ideias aprovadas"
          ajuda={`de ${i.decididas} decididas`}
        />
        <Tile
          valor={totalPrazo ? `${Math.round((i.noPrazo.noPrazo / totalPrazo) * 100)}%` : "—"}
          label="Entregas no prazo"
          ajuda={`${i.noPrazo.noPrazo} de ${totalPrazo} com previsão`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Secao titulo="Entregas por mês">
          <Barras
            dados={i.entregasPorMes.map((m) => ({ rotulo: m.rotulo, valor: m.entregas }))}
            unidade={(v) => `${v} entrega${v === 1 ? "" : "s"}`}
          />
        </Secao>
        <Secao titulo="Tempo médio em cada etapa de aprovação">
          <BarrasHorizontais
            dados={i.tempoPorEtapa.map((e) => ({ rotulo: e.etapa, valor: e.dias, extra: `${e.itens} aguardando agora` }))}
          />
          <p className="mt-3 text-xs text-muted-foreground">Mostra onde as ideias ficam mais tempo paradas.</p>
        </Secao>
      </div>

      <Secao titulo="Horas: previstas × registradas" className="mt-6">
        {i.horasPorProjeto.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum projeto com horas previstas ou apontadas ainda.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-gray-500">
              <tr>
                <th className="pb-2 font-medium">Projeto</th>
                <th className="w-24 pb-2 text-right font-medium">Previstas</th>
                <th className="w-24 pb-2 text-right font-medium">Registradas</th>
                <th className="w-1/3 pb-2 pl-4 font-medium">Consumo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {i.horasPorProjeto.map((h) => {
                const pct = h.previstas ? (h.registradas / h.previstas) * 100 : null;
                return (
                  <tr key={h.projeto}>
                    <td className="py-2">
                      <span className="mr-2 font-mono text-[11px] text-gray-500">{h.codigo}</span>
                      {h.projeto}
                    </td>
                    <td className="py-2 text-right tabular-nums">{h.previstas ?? "—"}</td>
                    <td className="py-2 text-right tabular-nums">{h.registradas}</td>
                    <td className="py-2 pl-4">
                      {pct == null ? (
                        <span className="text-xs text-muted-foreground">sem previsão</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Progress value={Math.min(100, pct)} className="h-1.5" indicatorClassName={pct > 100 ? "bg-red-500" : "bg-white"} />
                          <span className={cn("w-12 text-right text-xs tabular-nums", pct > 100 ? "text-red-400" : "text-muted-foreground")}>
                            {Math.round(pct)}%
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Secao>
    </PageShell>
  );
}

function Tile({ valor, label, ajuda }: { valor: string; label: string; ajuda: string }) {
  return (
    <div className="rounded-xl border border-gray-800/60 bg-gray-900/30 p-4">
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-gradient mt-2 text-3xl font-medium">{valor}</p>
      <p className="mt-1 text-[11px] text-gray-500">{ajuda}</p>
    </div>
  );
}

/** Colunas verticais de uma série só (sem legenda); valor ao passar o mouse e alternância para tabela. */
function Barras({ dados, unidade }: { dados: { rotulo: string; valor: number }[]; unidade: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [tabela, setTabela] = useState(false);
  const max = Math.max(1, ...dados.map((d) => d.valor));
  const ALTURA = 160;
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <BotaoTabela ativo={tabela} onClick={() => setTabela((t) => !t)} />
      </div>
      {tabela ? (
        <TabelaSimples linhas={dados.map((d) => [d.rotulo, unidade(d.valor)])} />
      ) : (
        <div className="relative">
          <div className="flex items-end gap-3 border-b border-gray-800" style={{ height: ALTURA }}>
            {dados.map((d, i) => (
              <div
                key={d.rotulo}
                className="relative flex h-full flex-1 items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                {hover === i && (
                  <div className="absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-md border border-gray-700 bg-black px-2 py-1 text-xs">
                    {d.rotulo}: <b>{unidade(d.valor)}</b>
                  </div>
                )}
                <div
                  className={cn("w-full max-w-10 rounded-t transition-colors", hover === i ? "bg-white" : "bg-gray-400")}
                  style={{ height: d.valor ? Math.max(4, (d.valor / max) * (ALTURA - 24)) : 0 }}
                />
                {d.valor > 0 && (
                  <span className="absolute text-[11px] tabular-nums text-gray-300" style={{ bottom: (d.valor / max) * (ALTURA - 24) + 4 }}>
                    {d.valor}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-3">
            {dados.map((d) => (
              <span key={d.rotulo} className="flex-1 text-center text-[11px] capitalize text-gray-500">
                {d.rotulo}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function BarrasHorizontais({ dados }: { dados: { rotulo: string; valor: number | null; extra: string }[] }) {
  const [tabela, setTabela] = useState(false);
  const max = Math.max(1, ...dados.map((d) => d.valor ?? 0));
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <BotaoTabela ativo={tabela} onClick={() => setTabela((t) => !t)} />
      </div>
      {tabela ? (
        <TabelaSimples linhas={dados.map((d) => [d.rotulo, fmtDias(d.valor), d.extra])} />
      ) : (
        <ul className="space-y-3">
          {dados.map((d) => (
            <li key={d.rotulo} title={`${d.rotulo}: ${fmtDias(d.valor)} · ${d.extra}`}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-gray-300">{d.rotulo}</span>
                <span className="tabular-nums text-gray-400">{fmtDias(d.valor)}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-gray-900">
                <div className="h-2 rounded-full bg-gray-400 transition-colors hover:bg-white" style={{ width: `${((d.valor ?? 0) / max) * 100}%` }} />
              </div>
              <p className="mt-0.5 text-[11px] text-gray-500">{d.extra}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BotaoTabela({ ativo, onClick }: { ativo: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1 text-[11px] text-gray-500 hover:text-white">
      {ativo ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
      {ativo ? "Gráfico" : "Tabela"}
    </button>
  );
}

function TabelaSimples({ linhas }: { linhas: string[][] }) {
  return (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-gray-800/60">
        {linhas.map((l) => (
          <tr key={l[0]}>
            {l.map((c, i) => (
              <td key={i} className={cn("py-1.5", i > 0 && "text-right text-gray-400")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
