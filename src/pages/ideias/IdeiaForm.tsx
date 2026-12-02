import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TagInput } from "@/components/common";
import { Escala } from "@/components/Escala";
import { pontuacao } from "@/services/projetosService";
import { ESFORCO_LABEL, type Esforco, type Ideia, type IdeiaInput } from "@/services/ideiasService";

const VAZIO: IdeiaInput = {
  titulo: "",
  problema: "",
  proposta: "",
  beneficio: "",
  areas: [],
  esforco: "M",
  tags: [],
  links: [],
  valor: 3,
  urgencia: 3,
};

export function IdeiaForm({
  open,
  onOpenChange,
  inicial,
  onSalvar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inicial?: Ideia | null;
  onSalvar: (input: IdeiaInput, enviar: boolean) => Promise<void>;
}) {
  const [f, setF] = useState<IdeiaInput>(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const editando = !!inicial;

  useEffect(() => {
    if (!open) return;
    setF(
      inicial
        ? {
            titulo: inicial.titulo,
            problema: inicial.problema,
            proposta: inicial.proposta,
            beneficio: inicial.beneficio,
            areas: inicial.areas ?? [],
            esforco: inicial.esforco,
            tags: inicial.tags ?? [],
            links: inicial.links ?? [],
            valor: inicial.valor ?? 3,
            urgencia: inicial.urgencia ?? 3,
          }
        : VAZIO,
    );
  }, [open, inicial]);

  const set = <K extends keyof IdeiaInput>(k: K, v: IdeiaInput[K]) => setF((p) => ({ ...p, [k]: v }));

  const salvar = async (enviar: boolean) => {
    if (!f.titulo.trim()) return toast.error("Dê um título para a ideia.");
    if (enviar && (!f.problema.trim() || !f.proposta.trim()))
      return toast.error("Para enviar à aprovação, descreva o problema e a proposta.");
    setSalvando(true);
    try {
      await onSalvar(
        { ...f, titulo: f.titulo.trim(), links: f.links.filter((l) => l.url.trim()) },
        enviar,
      );
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editando ? "Editar ideia" : "Nova ideia"}</DialogTitle>
          <DialogDescription>
            Descreva o problema antes da solução. Todo o time vê as ideias e acompanha as aprovações.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="titulo">Título</Label>
            <Input id="titulo" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} placeholder="Ex.: Automatizar a conferência de leituras" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="problema">Qual problema resolve?</Label>
            <Textarea id="problema" value={f.problema} onChange={(e) => set("problema", e.target.value)} placeholder="O que acontece hoje, quem sofre com isso e com que frequência." />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="proposta">Proposta</Label>
            <Textarea id="proposta" value={f.proposta} onChange={(e) => set("proposta", e.target.value)} placeholder="Como você resolveria. Pode citar tecnologias, sistemas envolvidos, fases." />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="beneficio">Benefício esperado</Label>
            <Textarea id="beneficio" className="min-h-[60px]" value={f.beneficio} onChange={(e) => set("beneficio", e.target.value)} placeholder="Ganho de tempo, redução de erro, receita, satisfação do associado…" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Esforço estimado</Label>
              <Select value={f.esforco} onValueChange={(v) => set("esforco", v as Esforco)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ESFORCO_LABEL) as Esforco[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {ESFORCO_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Áreas / sistemas impactados</Label>
              <TagInput value={f.areas} onChange={(v) => set("areas", v)} placeholder="ERP, Portal, Atendimento…" />
            </div>
          </div>
          <div className="grid gap-4 rounded-lg border border-gray-800 bg-gray-900/30 p-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Valor para a Coprel</Label>
              <Escala value={f.valor} onChange={(v) => set("valor", v)} rotulos={["baixo", "alto"]} />
            </div>
            <div className="grid gap-1.5">
              <Label>Urgência</Label>
              <Escala value={f.urgencia} onChange={(v) => set("urgencia", v)} rotulos={["pode esperar", "urgente"]} />
            </div>
            <div className="grid gap-1 text-sm">
              <Label>Pontuação</Label>
              <p className="text-gradient text-3xl font-medium">{pontuacao(f)}</p>
              <p className="text-[11px] text-muted-foreground">(valor × urgência) ÷ esforço</p>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Tags</Label>
            <TagInput value={f.tags} onChange={(v) => set("tags", v)} />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <Label>Links de referência</Label>
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1" onClick={() => set("links", [...f.links, { titulo: "", url: "" }])}>
                <Plus className="h-3.5 w-3.5" /> Link
              </Button>
            </div>
            {f.links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  placeholder="Descrição"
                  value={l.titulo}
                  className="w-1/3"
                  onChange={(e) => set("links", f.links.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))}
                />
                <Input
                  placeholder="https://…"
                  value={l.url}
                  onChange={(e) => set("links", f.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                />
                <Button type="button" size="icon" variant="ghost" onClick={() => set("links", f.links.filter((_, j) => j !== i))} aria-label="Remover link">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={salvando} onClick={() => salvar(false)}>
            {editando ? "Salvar alterações" : "Salvar rascunho"}
          </Button>
          {(!editando || inicial?.status === "rascunho" || inicial?.status === "devolvida") && (
            <Button disabled={salvando} onClick={() => salvar(true)}>
              {inicial?.status === "devolvida" ? "Salvar e reenviar" : "Enviar para aprovação"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
