import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Download, ExternalLink, FileText, Link2, ListOrdered, Loader2, MessageSquare, Pencil, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  anexarLink,
  anexarMaterial,
  buscarAula,
  comentarAula,
  excluirAula,
  LIMITE_MATERIAL_MB,
  listarAulas,
  listarComentariosAula,
  listarProgresso,
  listarTrilhas,
  marcarAssistida,
  quemAssistiu,
  removerMaterial,
  urlDoMaterial,
  type Material,
} from "@/services/conteudoService";
import { PageShell, LoadingSkeleton } from "@/components/shell";
import { PessoaAvatar, Secao, Tags, dataCurta, tempoRelativo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RichTextContent } from "@/components/kanban/RichTextContent";
import { confirmar } from "@/components/shell/confirmar";
import { cn } from "@/lib/utils";
import NaoEncontrado from "@/pages/NaoEncontrado";
import { VideoPlayer } from "./VideoPlayer";
import { AulaForm } from "./Formularios";

function tamanho(b: number | null) {
  if (!b) return "";
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export default function AulaPage() {
  const { id = "" } = useParams();
  const { user, profile, isCoordenador } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editar, setEditar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [comentario, setComentario] = useState("");
  const [linkNome, setLinkNome] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const aulaQ = useQuery({ queryKey: ["aula", id], queryFn: () => buscarAula(id) });
  const trilhasQ = useQuery({ queryKey: ["trilhas"], queryFn: listarTrilhas });
  const aulasQ = useQuery({ queryKey: ["aulas"], queryFn: listarAulas });
  const progQ = useQuery({ queryKey: ["progresso", user?.id], queryFn: () => listarProgresso(user!.id), enabled: !!user });
  const viuQ = useQuery({ queryKey: ["assistiram", id], queryFn: () => quemAssistiu(id) });
  const comQ = useQuery({ queryKey: ["comentarios-aula", id], queryFn: () => listarComentariosAula(id) });

  if (aulaQ.isLoading) return <PageShell><LoadingSkeleton /></PageShell>;
  const a = aulaQ.data;
  if (!a) return <NaoEncontrado />;

  const vista = progQ.data?.has(a.id) ?? false;
  const daTrilha = (aulasQ.data ?? []).filter((x) => x.trilha_id === a.trilha_id);
  const idx = daTrilha.findIndex((x) => x.id === a.id);
  const proxima = daTrilha[idx + 1];
  const podeEditar = isCoordenador || a.created_by === profile?.id;
  const recarregar = () => qc.invalidateQueries();

  const enviarArquivos = async (files: FileList | null) => {
    if (!files?.length) return;
    setEnviando(true);
    try {
      for (const f of Array.from(files)) await anexarMaterial(a.id, f);
      toast.success("Material anexado");
      await recarregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao anexar");
    } finally {
      setEnviando(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const abrirMaterial = async (m: Material) => {
    const url = await urlDoMaterial(m);
    if (url) window.open(url, "_blank", "noopener");
    else toast.error("Arquivo não encontrado neste navegador.");
  };

  return (
    <PageShell>
      <nav className="mb-3 flex items-center gap-1 text-xs text-muted-foreground">
        <Link to="/conteudo" className="hover:text-foreground">Conteúdo</Link>
        <span>/</span>
        <Link to={`/conteudo/trilha/${a.trilha_id}`} className="hover:text-foreground">
          {a.trilha?.icone} {a.trilha?.titulo}
        </Link>
      </nav>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <VideoPlayer url={a.video_url} />

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-gradient pb-1 text-3xl font-medium leading-tight">{a.titulo}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {[a.data_encontro && dataCurta(a.data_encontro), a.duracao_min && `${a.duracao_min} min`, a.palestrantes?.length && `com ${a.palestrantes.join(", ")}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <Tags tags={a.tags} className="mt-2" />
            </div>
            <div className="flex gap-2">
              <Button
                variant={vista ? "secondary" : "default"}
                className="gap-1.5"
                onClick={async () => {
                  await marcarAssistida(a.id, user!.id, !vista);
                  await recarregar();
                }}
              >
                {vista ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                {vista ? "Assistido" : "Marcar como assistido"}
              </Button>
              {podeEditar && (
                <>
                  <Button variant="outline" size="icon" onClick={() => setEditar(true)} aria-label="Editar">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    aria-label="Excluir"
                    onClick={async () => {
                      if (!(await confirmar(`Excluir "${a.titulo}" e seus materiais?`))) return;
                      await excluirAula(a.id);
                      await recarregar();
                      navigate(`/conteudo/trilha/${a.trilha_id}`);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          </div>

          {a.descricao && (
            <Secao titulo="Resumo">
              <RichTextContent value={a.descricao} className="rich-text-content text-sm" />
            </Secao>
          )}

          <Secao titulo={<span className="flex items-center gap-1.5"><MessageSquare className="h-4 w-4" /> Discussão</span>}>
            <ul className="space-y-3">
              {(comQ.data ?? []).map((c) => (
                <li key={c.id} className="flex gap-2">
                  <PessoaAvatar id={c.autor_id} nome={c.autor?.nome} className="h-7 w-7" />
                  <div className="rounded-lg bg-muted px-3 py-2">
                    <p className="text-xs">
                      <b>{c.autor?.nome}</b> <span className="text-muted-foreground">{tempoRelativo(c.created_at)}</span>
                    </p>
                    <p className="whitespace-pre-wrap text-sm">{c.corpo}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex gap-2">
              <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Dúvidas, complementos, links úteis…" className="min-h-[60px]" />
              <Button
                className="self-end"
                disabled={!comentario.trim()}
                onClick={async () => {
                  await comentarAula(a.id, comentario);
                  setComentario("");
                  await recarregar();
                }}
              >
                Enviar
              </Button>
            </div>
          </Secao>
        </div>

        <div className="space-y-5">
          <Secao
            titulo="Materiais"
            acao={
              <div className="flex gap-1">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="ghost" className="h-7 gap-1 px-2">
                      <Link2 className="h-3.5 w-3.5" /> Link
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="space-y-2">
                    <Input value={linkNome} onChange={(e) => setLinkNome(e.target.value)} placeholder="Nome (ex.: Slides)" />
                    <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" />
                    <Button
                      size="sm"
                      className="w-full"
                      disabled={!linkUrl.trim()}
                      onClick={async () => {
                        await anexarLink(a.id, linkNome.trim() || linkUrl.trim(), linkUrl.trim());
                        setLinkNome("");
                        setLinkUrl("");
                        await recarregar();
                      }}
                    >
                      Adicionar link
                    </Button>
                  </PopoverContent>
                </Popover>
                <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" disabled={enviando} onClick={() => fileRef.current?.click()}>
                  {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Arquivo
                </Button>
                <input ref={fileRef} type="file" multiple hidden onChange={(e) => enviarArquivos(e.target.files)} />
              </div>
            }
          >
            {(a.materiais ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Slides, PDFs, atas, links. Arquivos até {LIMITE_MATERIAL_MB} MB; maiores, use link.
              </p>
            ) : (
              <ul className="space-y-1">
                {(a.materiais ?? []).map((m) => (
                  <li key={m.id} className="group flex items-center gap-2 rounded-md p-1.5 hover:bg-accent">
                    {m.url ? <ExternalLink className="h-4 w-4 text-primary" /> : <FileText className="h-4 w-4 text-primary" />}
                    <button className="min-w-0 flex-1 truncate text-left text-sm hover:underline" onClick={() => abrirMaterial(m)}>
                      {m.nome}
                    </button>
                    <span className="text-[11px] text-muted-foreground">{tamanho(m.tamanho)}</span>
                    {!m.url && <Download className="h-3.5 w-3.5 text-muted-foreground" />}
                    {podeEditar && (
                      <button
                        className="opacity-0 group-hover:opacity-100"
                        aria-label="Remover material"
                        onClick={async () => {
                          if (!(await confirmar(`Remover "${m.nome}"?`))) return;
                          await removerMaterial(m);
                          await recarregar();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Secao>

          {a.projeto && (
            <Secao titulo="Projeto relacionado">
              <Link to={`/projetos/${a.projeto.id}`} className="flex items-center gap-2 text-sm text-primary hover:underline">
                <ListOrdered className="h-4 w-4" /> {a.projeto.titulo}
              </Link>
            </Secao>
          )}

          <Secao titulo={`Nesta trilha (${daTrilha.length})`}>
            <ol className="space-y-0.5">
              {daTrilha.map((x, i) => (
                <li key={x.id}>
                  <Link
                    to={`/conteudo/aula/${x.id}`}
                    className={cn("flex items-center gap-2 rounded-md p-1.5 text-sm hover:bg-accent", x.id === a.id && "bg-accent font-semibold")}
                  >
                    {progQ.data?.has(x.id) ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <span className="w-4 text-center text-xs text-muted-foreground">{i + 1}</span>}
                    <span className="truncate">{x.titulo}</span>
                  </Link>
                </li>
              ))}
            </ol>
            {proxima && (
              <Button asChild variant="secondary" size="sm" className="mt-3 h-auto w-full whitespace-normal py-2 text-left">
                <Link to={`/conteudo/aula/${proxima.id}`}>
                  <span className="line-clamp-2">Próximo: {proxima.titulo}</span>
                </Link>
              </Button>
            )}
          </Secao>

          <Secao titulo={`Quem já assistiu (${viuQ.data?.length ?? 0})`}>
            <div className="flex flex-wrap gap-1">
              {(viuQ.data ?? []).map((v) => (
                <PessoaAvatar key={v.profile_id} id={v.profile_id} nome={v.perfil?.nome} title={v.perfil?.nome} />
              ))}
              {viuQ.data?.length === 0 && <p className="text-sm text-muted-foreground">Ninguém ainda.</p>}
            </div>
          </Secao>
        </div>
      </div>

      <AulaForm open={editar} onOpenChange={setEditar} inicial={a} trilhas={trilhasQ.data ?? []} onSalvo={() => recarregar()} />
    </PageShell>
  );
}
