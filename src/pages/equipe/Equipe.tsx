import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Palmtree, Plus, Trash2, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { listarProjetos } from "@/services/projetosService";
import { atualizarPerfil, PAPEL_LABEL } from "@/services/pessoasService";
import { ausenteEm, listarAusencias, removerAusencia, salvarAusencia } from "@/services/equipeService";
import { listaKanbanEhConcluida } from "@/lib/kanban-card";
import { PageHeader, PageShell } from "@/components/shell";
import { PessoaAvatar, Secao, dataCurta } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";

async function cargaKanban() {
  const [mem, itens] = await Promise.all([
    supabase.from("card_members").select("profile_id, card:cards!inner(id, archived, list:board_lists(nome))"),
    supabase.from("card_checklist_items").select("assignee_id, concluido").eq("concluido", false),
  ]);
  const cartoes = new Map<string, number>();
  for (const m of (mem.data ?? []) as any[]) {
    if (m.card?.archived || listaKanbanEhConcluida(m.card?.list?.nome)) continue;
    cartoes.set(m.profile_id, (cartoes.get(m.profile_id) ?? 0) + 1);
  }
  const tarefas = new Map<string, number>();
  for (const i of (itens.data ?? []) as any[]) if (i.assignee_id) tarefas.set(i.assignee_id, (tarefas.get(i.assignee_id) ?? 0) + 1);
  return { cartoes, tarefas };
}

export default function Equipe() {
  const { perfis, isCoordenador } = useAuth();
  const qc = useQueryClient();
  const pQ = useQuery({ queryKey: ["projetos"], queryFn: listarProjetos });
  const aQ = useQuery({ queryKey: ["ausencias"], queryFn: listarAusencias });
  const kQ = useQuery({ queryKey: ["carga-kanban"], queryFn: cargaKanban });
  const hoje = new Date().toISOString().slice(0, 10);
  const ausencias = aQ.data ?? [];
  const [pessoa, setPessoa] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [motivo, setMotivo] = useState("Férias");

  const linhas = perfis.map((p) => {
    const ativos = (pQ.data ?? []).filter((x) => x.responsavel_id === p.id && x.status === "desenvolvimento");
    const naFila = (pQ.data ?? []).filter((x) => x.responsavel_id === p.id && x.status === "fila").length;
    const ausente = ausenteEm(ausencias, p.id, hoje);
    const proxima = ausencias.find((a) => a.profile_id === p.id && a.inicio > hoje);
    const cap = (p as { capacidade?: number }).capacidade ?? 2;
    return {
      p,
      ativos,
      naFila,
      ausente,
      proxima,
      cap,
      cartoes: kQ.data?.cartoes.get(p.id) ?? 0,
      tarefas: kQ.data?.tarefas.get(p.id) ?? 0,
      sobrecarga: ativos.length > cap,
    };
  });
  const alertas = linhas.filter((l) => l.sobrecarga || (l.ausente && l.ativos.length));

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/equipe")}
          icon={<UsersRound />}
          title="Equipe"
          description="Quem está com o quê, quem está fora e onde há sobrecarga. Capacidade = projetos em desenvolvimento ao mesmo tempo."
        />
      }
    >
      {alertas.length > 0 && (
        <div className="mb-6 space-y-2">
          {alertas.map((l) => (
            <p key={l.p.id} className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {l.sobrecarga
                ? `${l.p.nome} está com ${l.ativos.length} projetos em desenvolvimento (capacidade ${l.cap}).`
                : `${l.p.nome} está ausente (${l.ausente!.motivo.toLowerCase()} até ${dataCurta(l.ausente!.fim)}) com ${l.ativos.length} projeto(s) em andamento.`}
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {linhas.map((l) => (
          <div key={l.p.id} className={cn("rounded-xl border bg-gray-900/20 p-5", l.sobrecarga ? "border-amber-500/40" : "border-gray-800/60")}>
            <div className="flex items-center gap-3">
              <PessoaAvatar id={l.p.id} nome={l.p.nome} className="h-10 w-10 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{l.p.nome}</p>
                <p className="truncate text-xs text-muted-foreground">{l.p.cargo ?? PAPEL_LABEL[l.p.papel]}</p>
              </div>
              {l.ausente && (
                <span className="flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-300">
                  <Palmtree className="h-3 w-3" /> {l.ausente.motivo}
                </span>
              )}
            </div>
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                <span>Projetos em desenvolvimento</span>
                <span className={cn(l.sobrecarga && "text-amber-300")}>
                  {l.ativos.length} / {l.cap}
                </span>
              </div>
              <div className="flex gap-1">
                {Array.from({ length: Math.max(l.cap, l.ativos.length) }, (_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-1.5 flex-1 rounded-full",
                      i < l.ativos.length ? (i >= l.cap ? "bg-amber-400" : "bg-white") : "bg-gray-800",
                    )}
                  />
                ))}
              </div>
            </div>
            <ul className="mt-3 space-y-1">
              {l.ativos.map((p) => (
                <li key={p.id}>
                  <Link to={`/projetos/${p.id}`} className="block truncate text-sm text-white/80 hover:text-white">
                    <span className="mr-1.5 font-mono text-[11px] text-gray-500">{p.codigo}</span>
                    {p.titulo}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-gray-800/60 pt-3 text-center">
              <Num n={l.naFila} label="na fila" />
              <Num n={l.cartoes} label="cartões" />
              <Num n={l.tarefas} label="itens" />
            </div>
            {l.proxima && (
              <p className="mt-3 text-xs text-muted-foreground">
                Próxima ausência: {l.proxima.motivo.toLowerCase()} {dataCurta(l.proxima.inicio)}–{dataCurta(l.proxima.fim)}
              </p>
            )}
            {isCoordenador && (
              <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                Capacidade
                <Input
                  type="number"
                  min={1}
                  max={10}
                  defaultValue={l.cap}
                  className="h-7 w-16 text-xs"
                  onBlur={async (e) => {
                    const v = Number(e.target.value);
                    if (v && v !== l.cap) {
                      await atualizarPerfil(l.p.id, { capacidade: v } as never);
                      await qc.invalidateQueries();
                    }
                  }}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      <Secao titulo="Férias e ausências" className="mt-8">
        <form
          className="mb-4 grid gap-2 sm:grid-cols-[1fr_9rem_9rem_10rem_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (!pessoa || !inicio || !fim) throw new Error("Preencha pessoa e período.");
              await salvarAusencia({ profile_id: pessoa, inicio, fim, motivo });
              setInicio("");
              setFim("");
              await qc.invalidateQueries();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Erro");
            }
          }}
        >
          <Select value={pessoa} onValueChange={setPessoa}>
            <SelectTrigger className="h-9"><SelectValue placeholder="Pessoa" /></SelectTrigger>
            <SelectContent>
              {perfis.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className="h-9" />
          <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="h-9" />
          <Select value={motivo} onValueChange={setMotivo}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              {["Férias", "Folga", "Treinamento", "Licença", "Outro"].map((m) => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="secondary" type="submit"><Plus /> Registrar</Button>
        </form>
        <ul className="divide-y divide-gray-800/60">
          {ausencias
            .filter((a) => a.fim >= hoje)
            .map((a) => (
              <li key={a.id} className="group flex items-center gap-3 py-2 text-sm">
                <PessoaAvatar id={a.profile_id} nome={perfis.find((p) => p.id === a.profile_id)?.nome} className="h-6 w-6" />
                <span className="flex-1">{perfis.find((p) => p.id === a.profile_id)?.nome}</span>
                <span className="text-muted-foreground">{a.motivo}</span>
                <span className="w-48 text-right text-muted-foreground">{dataCurta(a.inicio)} → {dataCurta(a.fim)}</span>
                <button
                  className="opacity-0 group-hover:opacity-100"
                  aria-label="Remover ausência"
                  onClick={async () => {
                    await removerAusencia(a.id);
                    await qc.invalidateQueries();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </li>
            ))}
          {ausencias.filter((a) => a.fim >= hoje).length === 0 && <p className="text-sm text-muted-foreground">Nenhuma ausência futura.</p>}
        </ul>
      </Secao>
    </PageShell>
  );
}

function Num({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <p className="text-lg font-medium">{n}</p>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
    </div>
  );
}
