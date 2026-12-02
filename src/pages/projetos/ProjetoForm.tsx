import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TagInput } from "@/components/common";
import { Escala } from "@/components/Escala";
import { useAuth } from "@/contexts/AuthContext";
import { PRIORIDADE, pontuacao, type Esforco, type Prioridade, type Projeto } from "@/services/projetosService";
import { ESFORCO_LABEL } from "@/services/ideiasService";
import { listarSistemas } from "@/services/conhecimentoService";
import { CardRichTextEditor } from "@/components/kanban/CardRichTextEditor";

export type ProjetoCampos = Pick<
  Projeto,
  | "titulo"
  | "descricao"
  | "prioridade"
  | "responsavel_id"
  | "previsao"
  | "repositorio"
  | "tags"
  | "valor"
  | "urgencia"
  | "esforco"
  | "solicitante"
  | "solicitante_email"
  | "area"
  | "sistema_ids"
  | "horas_previstas"
>;

const VAZIO: ProjetoCampos = {
  titulo: "",
  descricao: "",
  prioridade: "media",
  responsavel_id: null,
  previsao: null,
  repositorio: null,
  tags: [],
  valor: 3,
  urgencia: 3,
  esforco: "M",
  solicitante: null,
  solicitante_email: null,
  area: null,
  sistema_ids: [],
  horas_previstas: null,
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
  const sistemasQ = useQuery({ queryKey: ["sistemas"], queryFn: listarSistemas, enabled: open });

  useEffect(() => {
    if (!open) return;
    if (!inicial) return setF(VAZIO);
    const campos = Object.keys(VAZIO) as (keyof ProjetoCampos)[];
    setF(Object.fromEntries(campos.map((k) => [k, inicial[k] ?? VAZIO[k]])) as ProjetoCampos);
  }, [open, inicial]);

  const set = <K extends keyof ProjetoCampos>(k: K, v: ProjetoCampos[K]) => setF((p) => ({ ...p, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{inicial ? "Editar projeto" : "Adicionar projeto à fila"}</DialogTitle>
          <DialogDescription>
            {inicial
              ? "Prioridade, pontuação, solicitante, sistemas e documentação."
              : "Use para demandas que já chegaram aprovadas. Ideias aprovadas no fluxo entram na fila sozinhas."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>Título</Label>
            <Input value={f.titulo} onChange={(e) => set("titulo", e.target.value)} />
          </div>

          <div className="grid gap-4 rounded-lg border border-gray-800 bg-gray-900/30 p-3 sm:grid-cols-4">
            <div className="grid gap-1.5">
              <Label>Valor</Label>
              <Escala value={f.valor} onChange={(v) => set("valor", v)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Urgência</Label>
              <Escala value={f.urgencia} onChange={(v) => set("urgencia", v)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Esforço</Label>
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
            <div>
              <Label>Pontuação</Label>
              <p className="text-gradient mt-1 text-3xl font-medium">{pontuacao(f)}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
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
            <div className="grid gap-1.5">
              <Label>Horas previstas</Label>
              <Input
                type="number"
                min={0}
                value={f.horas_previstas ?? ""}
                onChange={(e) => set("horas_previstas", e.target.value ? Number(e.target.value) : null)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Solicitante</Label>
              <Input value={f.solicitante ?? ""} onChange={(e) => set("solicitante", e.target.value || null)} placeholder="Quem pediu" />
            </div>
            <div className="grid gap-1.5">
              <Label>E-mail do solicitante</Label>
              <Input type="email" value={f.solicitante_email ?? ""} onChange={(e) => set("solicitante_email", e.target.value || null)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Área dona</Label>
              <Input value={f.area ?? ""} onChange={(e) => set("area", e.target.value || null)} placeholder="Ex.: Atendimento" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Repositório</Label>
              <Input value={f.repositorio ?? ""} onChange={(e) => set("repositorio", e.target.value || null)} placeholder="https://github.com/…" />
            </div>
            <div className="grid gap-1.5">
              <Label>Tags</Label>
              <TagInput value={f.tags} onChange={(v) => set("tags", v)} />
            </div>
          </div>

          {(sistemasQ.data ?? []).length > 0 && (
            <div className="grid gap-1.5">
              <Label>Sistemas impactados</Label>
              <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg border border-gray-800 p-3">
                {(sistemasQ.data ?? []).map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={f.sistema_ids.includes(s.id)}
                      onCheckedChange={(c) =>
                        set("sistema_ids", c ? [...f.sistema_ids, s.id] : f.sistema_ids.filter((x) => x !== s.id))
                      }
                    />
                    {s.sigla ? `${s.sigla} · ` : ""}
                    {s.nome}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label>Documentação / escopo</Label>
            <CardRichTextEditor value={f.descricao} onChange={(html) => set("descricao", html)} placeholder="Escopo, requisitos, critérios de aceite…" />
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
