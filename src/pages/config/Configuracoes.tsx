import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Database, Plug, Download, GitBranch, Plus, RotateCcw, Settings, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  atualizarEtapa,
  criarEtapa,
  listarEtapas,
  moverEtapa,
  removerEtapa,
  aprovadoresDaEtapa,
  type Etapa,
} from "@/services/workflowService";
import { atualizarPerfil, criarPerfil, removerPerfil, PAPEL_LABEL, type Papel } from "@/services/pessoasService";
import { localDb } from "@/data/localDb";
import { rodarSeed } from "@/data/seed";
import { PageHeader, PageShell } from "@/components/shell";
import { PessoaAvatar, Secao } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmar } from "@/components/shell/confirmar";
import { migalhaDaRota } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { ConfigIntegracoes } from "./ConfigIntegracoes";

type Aba = "fluxo" | "pessoas" | "integracoes" | "dados";
const PAPEIS: Papel[] = ["dev", "coordenador", "admin"];
const CORES = ["#3e63dd", "#8e4ec6", "#30a46c", "#f76b15", "#e5484d", "#0d9488", "#1b1464"];

export default function Configuracoes() {
  const { isAdmin } = useAuth();
  const [aba, setAba] = useState<Aba>("fluxo");
  const abas: { id: Aba; label: string; icon: typeof Users }[] = [
    { id: "fluxo", label: "Fluxo de aprovação", icon: GitBranch },
    { id: "pessoas", label: "Pessoas e papéis", icon: Users },
    { id: "integracoes", label: "Padrões e integrações", icon: Plug },
    { id: "dados", label: "Dados (modo teste)", icon: Database },
  ];
  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/config")}
          icon={<Settings />}
          title="Configurações"
          description={isAdmin ? "Defina as etapas de aprovação, quem participa e gerencie os dados." : "Somente administradores alteram estas configurações."}
        />
      }
    >
      <div className="mb-6 flex gap-1 border-b">
        {abas.map((a) => (
          <button
            key={a.id}
            onClick={() => setAba(a.id)}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2 text-sm font-medium",
              aba === a.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <a.icon className="h-4 w-4" /> {a.label}
          </button>
        ))}
      </div>
      {aba === "fluxo" && <Fluxo podeEditar={isAdmin} />}
      {aba === "pessoas" && <Pessoas podeEditar={isAdmin} />}
      {aba === "integracoes" && <ConfigIntegracoes podeEditar={isAdmin} />}
      {aba === "dados" && <Dados />}
    </PageShell>
  );
}

function Fluxo({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["etapas"], queryFn: listarEtapas });
  const etapas = q.data ?? [];
  const recarregar = () => qc.invalidateQueries();

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Toda ideia enviada passa por estas etapas, na ordem. Em cada etapa, os aprovadores podem <b>aprovar</b>,{" "}
        <b>devolver para ajuste</b> ou <b>reprovar</b>, sempre com parecer visível a todos. Aprovada na última etapa, a ideia vira um
        projeto no fim da fila.
      </p>
      {etapas.map((e, i) => (
        <EtapaEditor
          key={e.id}
          etapa={e}
          indice={i}
          total={etapas.length}
          podeEditar={podeEditar}
          onMover={async (d) => {
            await moverEtapa(etapas, e.id, d);
            await recarregar();
          }}
          onSalvo={recarregar}
        />
      ))}
      {podeEditar && (
        <Button
          variant="outline"
          className="gap-1.5"
          onClick={async () => {
            await criarEtapa({ nome: "Nova etapa", papeis: ["coordenador"], cor: CORES[etapas.length % CORES.length] });
            await recarregar();
          }}
        >
          <Plus className="h-4 w-4" /> Adicionar etapa
        </Button>
      )}
    </div>
  );
}

function EtapaEditor({
  etapa,
  indice,
  total,
  podeEditar,
  onMover,
  onSalvo,
}: {
  etapa: Etapa;
  indice: number;
  total: number;
  podeEditar: boolean;
  onMover: (d: -1 | 1) => void;
  onSalvo: () => void;
}) {
  const { perfis } = useAuth();
  const [e, setE] = useState(etapa);
  const sujo = JSON.stringify(e) !== JSON.stringify(etapa);
  const set = <K extends keyof Etapa>(k: K, v: Etapa[K]) => setE((p) => ({ ...p, [k]: v }));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const aprovadores = aprovadoresDaEtapa(e, perfis);

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm" style={{ borderLeft: `4px solid ${e.cor}` }}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: e.cor }}>
          {indice + 1}
        </span>
        <div className="grid min-w-0 flex-1 gap-3">
          <Input value={e.nome} disabled={!podeEditar} onChange={(ev) => set("nome", ev.target.value)} className="font-semibold" />
          <Textarea
            value={e.descricao ?? ""}
            disabled={!podeEditar}
            onChange={(ev) => set("descricao", ev.target.value)}
            placeholder="O que se avalia nesta etapa"
            className="min-h-[50px]"
          />
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Label className="text-xs text-muted-foreground">Papéis que aprovam</Label>
              <div className="mt-2 space-y-1.5">
                {PAPEIS.map((p) => (
                  <label key={p} className="flex items-center gap-2 text-sm">
                    <Checkbox disabled={!podeEditar} checked={e.papeis.includes(p)} onCheckedChange={() => set("papeis", toggle(e.papeis, p))} />
                    {PAPEL_LABEL[p]}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Pessoas específicas</Label>
              <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
                {perfis.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      disabled={!podeEditar}
                      checked={e.aprovadores.includes(p.id)}
                      onCheckedChange={() => set("aprovadores", toggle(e.aprovadores, p.id))}
                    />
                    {p.nome}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground">Regra</Label>
                <Select disabled={!podeEditar} value={e.regra} onValueChange={(v) => set("regra", v as Etapa["regra"])}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="qualquer">Basta um aprovar</SelectItem>
                    <SelectItem value="todos">Todos precisam aprovar</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox disabled={!podeEditar} checked={e.exige_parecer} onCheckedChange={(c) => set("exige_parecer", !!c)} />
                Parecer obrigatório ao aprovar
              </label>
              <div className="flex gap-1.5">
                {CORES.map((c) => (
                  <button
                    key={c}
                    disabled={!podeEditar}
                    onClick={() => set("cor", c)}
                    className="h-5 w-5 rounded-full"
                    style={{ background: c, boxShadow: e.cor === c ? `0 0 0 2px white, 0 0 0 3px ${c}` : undefined }}
                    aria-label={`Cor ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Aprovadores efetivos: {aprovadores.length ? aprovadores.map((p) => p.nome).join(", ") : <b className="text-destructive">ninguém — configure papéis ou pessoas</b>}
          </p>
        </div>
        {podeEditar && (
          <div className="flex flex-col gap-1">
            <Button size="icon" variant="ghost" disabled={indice === 0} onClick={() => onMover(-1)} aria-label="Subir">
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" disabled={indice === total - 1} onClick={() => onMover(1)} aria-label="Descer">
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="text-destructive"
              aria-label="Remover etapa"
              onClick={async () => {
                if (!(await confirmar(`Remover a etapa "${etapa.nome}"?`))) return;
                try {
                  await removerEtapa(etapa.id);
                  onSalvo();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Erro");
                }
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
      {podeEditar && sujo && (
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setE(etapa)}>
            Descartar
          </Button>
          <Button
            size="sm"
            onClick={async () => {
              await atualizarEtapa(e.id, {
                nome: e.nome,
                descricao: e.descricao,
                papeis: e.papeis,
                aprovadores: e.aprovadores,
                regra: e.regra,
                exige_parecer: e.exige_parecer,
                cor: e.cor,
              });
              toast.success("Etapa salva");
              onSalvo();
            }}
          >
            Salvar etapa
          </Button>
        </div>
      )}
    </div>
  );
}

function Pessoas({ podeEditar }: { podeEditar: boolean }) {
  const { perfis, profile } = useAuth();
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState<Papel>("dev");
  const recarregar = () => qc.invalidateQueries();

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Secao titulo={`Pessoas (${perfis.length})`} className="lg:col-span-2">
        <ul className="divide-y">
          {perfis.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <PessoaAvatar id={p.id} nome={p.nome} className="h-8 w-8" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{p.nome}</p>
                <p className="text-xs text-muted-foreground">{p.email} {p.cargo ? `· ${p.cargo}` : ""}</p>
              </div>
              <Select
                disabled={!podeEditar}
                value={p.papel}
                onValueChange={async (v) => {
                  await atualizarPerfil(p.id, { papel: v as Papel });
                  await recarregar();
                }}
              >
                <SelectTrigger className="h-8 w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAPEIS.map((x) => (
                    <SelectItem key={x} value={x}>
                      {PAPEL_LABEL[x]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {podeEditar && p.id !== profile?.id && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label="Remover pessoa"
                  onClick={async () => {
                    if (!(await confirmar(`Remover ${p.nome}? Comentários e itens criados por essa pessoa ficam sem autor.`))) return;
                    await removerPerfil(p.id);
                    await recarregar();
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Secao>
      <Secao titulo="Adicionar pessoa">
        {podeEditar ? (
          <div className="grid gap-3">
            <Input placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
            <Input placeholder="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Select value={papel} onValueChange={(v) => setPapel(v as Papel)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAPEIS.map((x) => (
                  <SelectItem key={x} value={x}>
                    {PAPEL_LABEL[x]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!nome.trim()}
              onClick={async () => {
                await criarPerfil({ nome: nome.trim(), email: email.trim(), papel });
                setNome("");
                setEmail("");
                await recarregar();
                toast.success("Pessoa adicionada e incluída nos times");
              }}
            >
              Adicionar
            </Button>
            <p className="text-xs text-muted-foreground">
              No modo teste não há senha: troque de pessoa no seletor do menu lateral. Na versão com banco, cada pessoa terá login e senha.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Só administradores adicionam pessoas.</p>
        )}
      </Secao>
    </div>
  );
}

function Dados() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const exportar = async () => {
    const dump = await localDb.exportAll();
    const blob = new Blob([JSON.stringify(dump)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `portal-dev-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importar = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dump = JSON.parse(await file.text());
      if (!dump?.tabelas) throw new Error("Arquivo não é um backup do Portal DEV.");
      if (!(await confirmar("Substituir TODOS os dados deste navegador pelo backup?"))) return;
      await localDb.importAll(dump);
      await qc.invalidateQueries();
      toast.success("Backup restaurado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao importar");
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
        <b>Modo teste:</b> os dados ficam salvos <b>neste navegador</b> (localStorage + IndexedDB). Outra pessoa, em outro computador,
        não vê o que você cadastrou. Para compartilhar uma configuração, exporte o backup e importe na outra máquina. Quando o
        Supabase for ligado, isso deixa de ser necessário.
      </div>
      <Secao titulo="Backup">
        <div className="flex flex-wrap gap-2">
          <Button className="gap-1.5" onClick={exportar}>
            <Download className="h-4 w-4" /> Exportar backup (.json)
          </Button>
          <Button variant="outline" className="gap-1.5" disabled={!isAdmin} onClick={() => inputRef.current?.click()}>
            <Upload className="h-4 w-4" /> Importar backup
          </Button>
          <input ref={inputRef} type="file" accept="application/json" hidden onChange={(e) => importar(e.target.files?.[0])} />
        </div>
      </Secao>
      <Secao titulo="Recomeçar">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={!isAdmin}
            onClick={async () => {
              if (!(await confirmar("Apagar tudo e recriar os dados de exemplo?"))) return;
              await localDb.resetAll();
              await rodarSeed();
              await qc.invalidateQueries();
              toast.success("Dados de exemplo restaurados");
            }}
          >
            <RotateCcw className="h-4 w-4" /> Restaurar dados de exemplo
          </Button>
          <Button
            variant="destructive"
            className="gap-1.5"
            disabled={!isAdmin}
            onClick={async () => {
              if (!(await confirmar("Apagar TODOS os dados e começar vazio? Fica só um administrador. Não dá para desfazer (exporte antes, se quiser).")))
                return;
              await localDb.resetAll();
              await rodarSeedMinimo();
              await qc.invalidateQueries();
              toast.success("Portal zerado");
            }}
          >
            <Trash2 className="h-4 w-4" /> Começar do zero
          </Button>
        </div>
      </Secao>
    </div>
  );
}

async function rodarSeedMinimo() {
  const { supabase } = await import("@/integrations/supabase/client");
  const { setCurrentUserId } = await import("@/data/session");
  const { data: admin } = await supabase
    .from("profiles")
    .insert({ nome: "Administrador", email: "", papel: "admin" })
    .select()
    .single();
  setCurrentUserId(admin.id);
  const { data: team } = await supabase
    .from("teams")
    .insert({ nome: "Desenvolvimento", slug: "desenvolvimento", created_by: admin.id })
    .select()
    .single();
  await supabase.from("boards").insert({ team_id: team.id, nome: "Desenvolvimento", created_by: admin.id });
  await supabase.from("workflow_etapas").insert([
    { nome: "Triagem técnica", papeis: ["coordenador", "admin"], posicao: 1000, cor: "#3e63dd" },
    { nome: "Aprovação da gestão", papeis: ["admin"], posicao: 2000, cor: "#30a46c", exige_parecer: false },
  ]);
  await supabase.from("trilhas").insert({ titulo: "Encontros DEV", icone: "🎥", descricao: "Gravações das reuniões do time." });
  localDb.flushNow();
}
