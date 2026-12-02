import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpenText, CheckCircle2, Clock, Plus, Search, Video } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { listarAulas, listarProgresso, listarTrilhas, videoEmbed, type Aula } from "@/services/conteudoService";
import { PageHeader, PageShell, EmptyState } from "@/components/shell";
import { Tags, dataCurta } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { migalhaDaRota } from "@/config/navigation";
import { AulaForm, TrilhaForm } from "./Formularios";

export default function Conteudo() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busca, setBusca] = useState("");
  const [novaTrilha, setNovaTrilha] = useState(false);
  const [novaAula, setNovaAula] = useState(false);
  const trilhasQ = useQuery({ queryKey: ["trilhas"], queryFn: listarTrilhas });
  const aulasQ = useQuery({ queryKey: ["aulas"], queryFn: listarAulas });
  const progQ = useQuery({ queryKey: ["progresso", user?.id], queryFn: () => listarProgresso(user!.id), enabled: !!user });

  const trilhas = trilhasQ.data ?? [];
  const aulas = aulasQ.data ?? [];
  const vistas = progQ.data ?? new Set<string>();

  const resultado = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return null;
    return aulas.filter((a) =>
      [a.titulo, a.descricao.replace(/<[^>]+>/g, " "), ...(a.tags ?? []), ...(a.palestrantes ?? []), a.trilha?.titulo]
        .join(" ")
        .toLowerCase()
        .includes(t),
    );
  }, [busca, aulas]);

  const recentes = [...aulas].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 4);

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/conteudo")}
          icon={<BookOpenText />}
          title="Conteúdo"
          description="Gravações dos encontros, processos e padrões do time — o conhecimento do DEV num lugar só."
          secondaryActions={
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setNovaTrilha(true)}>
              <Plus className="h-4 w-4" /> Trilha
            </Button>
          }
          primaryAction={
            <Button className="gap-1.5" onClick={() => setNovaAula(true)} disabled={!trilhas.length}>
              <Plus className="h-4 w-4" /> Novo conteúdo
            </Button>
          }
        />
      }
    >
      <div className="relative max-w-lg">
        <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por assunto, tag, apresentador…"
          className="h-11 pl-9"
        />
      </div>

      {resultado ? (
        <div className="mt-6">
          <p className="mb-3 text-sm text-muted-foreground">{resultado.length} resultado(s)</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {resultado.map((a) => (
              <AulaCard key={a.id} aula={a} vista={vistas.has(a.id)} />
            ))}
          </div>
        </div>
      ) : (
        <>
          <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Trilhas</h2>
          {trilhas.length === 0 ? (
            <EmptyState icon={<BookOpenText />} title="Nenhuma trilha" action={<Button onClick={() => setNovaTrilha(true)}>Criar trilha</Button>} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {trilhas.map((t) => {
                const ids = (t.aulas ?? []).map((a) => a.id);
                const feitas = ids.filter((id) => vistas.has(id)).length;
                const pct = ids.length ? Math.round((feitas / ids.length) * 100) : 0;
                return (
                  <Link
                    key={t.id}
                    to={`/conteudo/trilha/${t.id}`}
                    className="group overflow-hidden rounded-xl border border-gray-800/60 bg-gray-900/20 transition-colors hover:border-gray-700"
                  >
                    <div className="relative flex h-24 items-center justify-center border-b border-gray-800/60 bg-gradient-to-b from-gray-900 to-black text-4xl">
                      <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: t.cor }} />
                      <span className="transition-transform group-hover:scale-110">{t.icone}</span>
                    </div>
                    <div className="p-4">
                      <h3 className="font-semibold">{t.titulo}</h3>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{t.descricao}</p>
                      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                        <span>{ids.length} conteúdo(s)</span>
                        <span>{feitas}/{ids.length} vistos</span>
                      </div>
                      <Progress value={pct} className="mt-1.5 h-1.5" indicatorClassName="bg-coprel-lime" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {recentes.length > 0 && (
            <>
              <h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Adicionados recentemente</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {recentes.map((a) => (
                  <AulaCard key={a.id} aula={a} vista={vistas.has(a.id)} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      <TrilhaForm open={novaTrilha} onOpenChange={setNovaTrilha} onSalvo={() => qc.invalidateQueries()} />
      <AulaForm
        open={novaAula}
        onOpenChange={setNovaAula}
        trilhas={trilhas}
        onSalvo={async (id) => {
          await qc.invalidateQueries();
          navigate(`/conteudo/aula/${id}`);
        }}
      />
    </PageShell>
  );
}

export function AulaCard({ aula: a, vista }: { aula: Aula; vista: boolean }) {
  const temVideo = !!videoEmbed(a.video_url);
  return (
    <Link to={`/conteudo/aula/${a.id}`} className="group flex flex-col rounded-xl border bg-card p-4 shadow-sm hover:border-primary/40">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{a.trilha?.icone}</span>
        <span className="truncate">{a.trilha?.titulo}</span>
        {vista && <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-400" />}
      </div>
      <h3 className="mt-2 font-semibold leading-snug group-hover:text-primary">{a.titulo}</h3>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        {temVideo && (
          <span className="flex items-center gap-1">
            <Video className="h-3.5 w-3.5" /> vídeo
          </span>
        )}
        {a.duracao_min ? (
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> {a.duracao_min} min
          </span>
        ) : null}
        {a.data_encontro && <span>{dataCurta(a.data_encontro)}</span>}
      </div>
      <Tags tags={a.tags} className="mt-auto pt-3" />
    </Link>
  );
}
