import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmojiPickerField } from "@/components/ui/EmojiPickerField";
import { TagInput } from "@/components/common";
import { CardRichTextEditor } from "@/components/kanban/CardRichTextEditor";
import { listarProjetos } from "@/services/projetosService";
import { salvarAula, salvarTrilha, videoEmbed, type Aula, type AulaInput, type Trilha } from "@/services/conteudoService";
import { VideoPlayer } from "./VideoPlayer";

const CORES = ["#1b1464", "#3e63dd", "#30a46c", "#8e4ec6", "#f76b15", "#e5484d", "#0d9488", "#9fbb00"];

export function TrilhaForm({
  open,
  onOpenChange,
  inicial,
  onSalvo,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inicial?: Trilha | null;
  onSalvo: () => void;
}) {
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [icone, setIcone] = useState("📚");
  const [cor, setCor] = useState(CORES[0]);
  useEffect(() => {
    if (!open) return;
    setTitulo(inicial?.titulo ?? "");
    setDescricao(inicial?.descricao ?? "");
    setIcone(inicial?.icone ?? "📚");
    setCor(inicial?.cor ?? CORES[0]);
  }, [open, inicial]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar trilha" : "Nova trilha"}</DialogTitle>
          <DialogDescription>Trilhas agrupam conteúdos: encontros, padrões, processos, onboarding…</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="flex gap-2">
            <EmojiPickerField value={icone} onChange={(v) => setIcone(v || "📚")} />
            <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Nome da trilha" />
          </div>
          <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Para que serve esta trilha" />
          <div className="flex gap-2">
            {CORES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCor(c)}
                className="h-7 w-7 rounded-full ring-offset-2"
                style={{ background: c, boxShadow: cor === c ? `0 0 0 2px white, 0 0 0 4px ${c}` : undefined }}
                aria-label={`Cor ${c}`}
              />
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={async () => {
              if (!titulo.trim()) return toast.error("Dê um nome para a trilha.");
              await salvarTrilha({ id: inicial?.id, titulo: titulo.trim(), descricao, icone, cor });
              onSalvo();
              onOpenChange(false);
            }}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const VAZIO: AulaInput = {
  trilha_id: "",
  titulo: "",
  descricao: "",
  video_url: null,
  data_encontro: null,
  palestrantes: [],
  duracao_min: null,
  tags: [],
  projeto_id: null,
};

export function AulaForm({
  open,
  onOpenChange,
  inicial,
  trilhas,
  trilhaPadrao,
  onSalvo,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inicial?: Aula | null;
  trilhas: Trilha[];
  trilhaPadrao?: string;
  onSalvo: (id: string) => void;
}) {
  const [f, setF] = useState<AulaInput>(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const projetosQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos, enabled: open });

  useEffect(() => {
    if (!open) return;
    setF(
      inicial
        ? {
            trilha_id: inicial.trilha_id,
            titulo: inicial.titulo,
            descricao: inicial.descricao,
            video_url: inicial.video_url,
            data_encontro: inicial.data_encontro,
            palestrantes: inicial.palestrantes ?? [],
            duracao_min: inicial.duracao_min,
            tags: inicial.tags ?? [],
            projeto_id: inicial.projeto_id,
          }
        : { ...VAZIO, trilha_id: trilhaPadrao ?? trilhas[0]?.id ?? "" },
    );
  }, [open, inicial, trilhaPadrao, trilhas]);

  const set = <K extends keyof AulaInput>(k: K, v: AulaInput[K]) => setF((p) => ({ ...p, [k]: v }));
  const embed = videoEmbed(f.video_url);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar conteúdo" : "Novo conteúdo"}</DialogTitle>
          <DialogDescription>
            Gravação de encontro, explicação de processo, padrão de código… Cole o link do vídeo (Teams/Stream, YouTube, Drive, Loom) e anexe materiais depois.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Título</Label>
              <Input value={f.titulo} onChange={(e) => set("titulo", e.target.value)} placeholder="Ex.: Encontro DEV #13 — arquitetura da integração" />
            </div>
            <div className="grid gap-1.5">
              <Label>Trilha</Label>
              <Select value={f.trilha_id} onValueChange={(v) => set("trilha_id", v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Escolha" />
                </SelectTrigger>
                <SelectContent>
                  {trilhas.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.icone} {t.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Link do vídeo / gravação</Label>
            <Input value={f.video_url ?? ""} onChange={(e) => set("video_url", e.target.value || null)} placeholder="https://…" />
            {f.video_url && (
              <p className="text-xs text-muted-foreground">
                {embed ? (embed.kind === "link" ? `Abrirá em nova aba (${embed.provedor}).` : `Toca aqui dentro (${embed.provedor}).`) : "Link inválido."}
              </p>
            )}
            {embed && embed.kind !== "link" && <VideoPlayer url={f.video_url} className="max-h-60" />}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Data do encontro</Label>
              <Input type="date" value={f.data_encontro ?? ""} onChange={(e) => set("data_encontro", e.target.value || null)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Duração (min)</Label>
              <Input
                type="number"
                min={0}
                value={f.duracao_min ?? ""}
                onChange={(e) => set("duracao_min", e.target.value ? Number(e.target.value) : null)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Projeto relacionado</Label>
              <Select value={f.projeto_id ?? "nenhum"} onValueChange={(v) => set("projeto_id", v === "nenhum" ? null : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nenhum">Nenhum</SelectItem>
                  {(projetosQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Apresentadores</Label>
              <TagInput normalizar={false} value={f.palestrantes} onChange={(v) => set("palestrantes", v)} placeholder="Nome e Enter" />
            </div>
            <div className="grid gap-1.5">
              <Label>Tags</Label>
              <TagInput value={f.tags} onChange={(v) => set("tags", v)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Resumo, decisões e pontos-chave</Label>
            <CardRichTextEditor value={f.descricao} onChange={(html) => set("descricao", html)} placeholder="O que foi apresentado, decisões tomadas, links citados…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={salvando}
            onClick={async () => {
              if (!f.titulo.trim()) return toast.error("Informe o título.");
              if (!f.trilha_id) return toast.error("Escolha a trilha.");
              setSalvando(true);
              try {
                const id = await salvarAula(inicial?.id ?? null, { ...f, titulo: f.titulo.trim() });
                onSalvo(id);
                onOpenChange(false);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Erro ao salvar");
              } finally {
                setSalvando(false);
              }
            }}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
