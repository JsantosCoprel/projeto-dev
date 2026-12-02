import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Clock, Pencil, Plus, Trash2, Video } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { excluirTrilha, listarAulas, listarProgresso, listarTrilhas, videoEmbed } from "@/services/conteudoService";
import { PageHeader, PageShell, EmptyState, LoadingSkeleton } from "@/components/shell";
import { Tags, dataCurta } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import NaoEncontrado from "@/pages/NaoEncontrado";
import { AulaForm, TrilhaForm } from "./Formularios";

export default function TrilhaPage() {
  const { id = "" } = useParams();
  const { user, isCoordenador } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editar, setEditar] = useState(false);
  const [novaAula, setNovaAula] = useState(false);
  const trilhasQ = useQuery({ queryKey: ["trilhas"], queryFn: listarTrilhas });
  const aulasQ = useQuery({ queryKey: ["aulas"], queryFn: listarAulas });
  const progQ = useQuery({ queryKey: ["progresso", user?.id], queryFn: () => listarProgresso(user!.id), enabled: !!user });

  if (trilhasQ.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;
  const trilha = trilhasQ.data?.find((t) => t.id === id);
  if (!trilha) return <NaoEncontrado />;
  const aulas = (aulasQ.data ?? []).filter((a) => a.trilha_id === id);
  const vistas = progQ.data ?? new Set<string>();
  const feitas = aulas.filter((a) => vistas.has(a.id)).length;

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/conteudo", [{ label: trilha.titulo }])}
          icon={<span className="text-xl">{trilha.icone}</span>}
          title={trilha.titulo}
          description={trilha.descricao}
          secondaryActions={
            <>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditar(true)}>
                <Pencil className="h-4 w-4" /> Editar
              </Button>
              {isCoordenador && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  onClick={async () => {
                    if (!(await confirmar(`Excluir a trilha "${trilha.titulo}" e seus ${aulas.length} conteúdo(s)?`))) return;
                    await excluirTrilha(trilha.id);
                    await qc.invalidateQueries();
                    navigate("/conteudo");
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </>
          }
          primaryAction={
            <Button className="gap-1.5" onClick={() => setNovaAula(true)}>
              <Plus className="h-4 w-4" /> Conteúdo
            </Button>
          }
        />
      }
    >
      <div className="mb-6 max-w-md">
        <div className="mb-1 flex justify-between text-xs text-muted-foreground">
          <span>Seu progresso</span>
          <span>
            {feitas} de {aulas.length}
          </span>
        </div>
        <Progress value={aulas.length ? (feitas / aulas.length) * 100 : 0} indicatorClassName="bg-coprel-lime" />
      </div>

      {aulas.length === 0 ? (
        <EmptyState icon={<Video />} title="Trilha vazia" description="Adicione a primeira gravação ou material." />
      ) : (
        <ol className="space-y-2">
          {aulas.map((a, i) => (
            <li key={a.id}>
              <Link to={`/conteudo/aula/${a.id}`} className="flex items-center gap-4 rounded-xl border bg-card p-4 shadow-sm hover:border-primary/40">
                {vistas.has(a.id) ? (
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-400" />
                ) : (
                  <Circle className="h-6 w-6 shrink-0 text-muted-foreground/50" />
                )}
                <span className="w-6 text-sm font-bold text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.titulo}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {videoEmbed(a.video_url) && (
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
                    {a.palestrantes?.length > 0 && <span>com {a.palestrantes.join(", ")}</span>}
                    {(a.materiais?.length ?? 0) > 0 && <span>{a.materiais!.length} material(is)</span>}
                  </div>
                </div>
                <Tags tags={a.tags} className="hidden md:flex" />
              </Link>
            </li>
          ))}
        </ol>
      )}

      <TrilhaForm open={editar} onOpenChange={setEditar} inicial={trilha} onSalvo={() => qc.invalidateQueries()} />
      <AulaForm
        open={novaAula}
        onOpenChange={setNovaAula}
        trilhas={trilhasQ.data ?? []}
        trilhaPadrao={trilha.id}
        onSalvo={async (aulaId) => {
          await qc.invalidateQueries();
          navigate(`/conteudo/aula/${aulaId}`);
        }}
      />
    </PageShell>
  );
}
