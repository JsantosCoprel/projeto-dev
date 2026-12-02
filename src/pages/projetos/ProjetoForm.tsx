import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TagInput } from "@/components/common";
import { useAuth } from "@/contexts/AuthContext";
import { PRIORIDADE, type Prioridade, type Projeto } from "@/services/projetosService";
import { CardRichTextEditor } from "@/components/kanban/CardRichTextEditor";

export type ProjetoCampos = Pick<Projeto, "titulo" | "descricao" | "prioridade" | "responsavel_id" | "previsao" | "repositorio" | "tags">;

const VAZIO: ProjetoCampos = {
  titulo: "",
  descricao: "",
  prioridade: "media",
  responsavel_id: null,
  previsao: null,
  repositorio: null,
  tags: [],
};

export function ProjetoForm({
  open,
  onOpenChange,
  inicial,
  onSalvar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inicial?: Projeto | null;
  onSalvar: (c: ProjetoCampos) => Promise<void>;
}) {
  const { perfis } = useAuth();
  const [f, setF] = useState<ProjetoCampos>(VAZIO);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF(
      inicial
        ? {
            titulo: inicial.titulo,
            descricao: inicial.descricao,
            prioridade: inicial.prioridade,
            responsavel_id: inicial.responsavel_id,
            previsao: inicial.previsao,
            repositorio: inicial.repositorio,
            tags: inicial.tags ?? [],
          }
        : VAZIO,
    );
  }, [open, inicial]);

  const set = <K extends keyof ProjetoCampos>(k: K, v: ProjetoCampos[K]) => setF((p) => ({ ...p, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar projeto" : "Adicionar projeto à fila"}</DialogTitle>
          <DialogDescription>
            {inicial
              ? "Atualize prioridade, responsável e documentação."
              : "Use para demandas que já chegaram aprovadas. Ideias aprovadas no fluxo entram na fila sozinhas."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>Título</Label>
            <Input value={f.titulo} onChange={(e) => set("titulo", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Prioridade</Label>
              <Select value={f.prioridade} onValueChange={(v) => set("prioridade", v as Prioridade)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PRIORIDADE) as Prioridade[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {PRIORIDADE[k].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Responsável</Label>
              <Select value={f.responsavel_id ?? "ninguem"} onValueChange={(v) => set("responsavel_id", v === "ninguem" ? null : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguem">A definir</SelectItem>
                  {perfis.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Previsão de entrega</Label>
              <Input type="date" value={f.previsao ?? ""} onChange={(e) => set("previsao", e.target.value || null)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Repositório / link técnico</Label>
            <Input value={f.repositorio ?? ""} onChange={(e) => set("repositorio", e.target.value || null)} placeholder="https://git…" />
          </div>
          <div className="grid gap-1.5">
            <Label>Tags</Label>
            <TagInput value={f.tags} onChange={(v) => set("tags", v)} />
          </div>
          <div className="grid gap-1.5">
            <Label>Documentação / escopo</Label>
            <CardRichTextEditor value={f.descricao} onChange={(html) => set("descricao", html)} placeholder="Escopo, decisões, requisitos, critérios de aceite…" />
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
              setSalvando(true);
              try {
                await onSalvar({ ...f, titulo: f.titulo.trim() });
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
