import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DOD_PADRAO, lerConfig, salvarConfig } from "@/services/configService";
import { Secao } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ConfigIntegracoes({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["config"], queryFn: lerConfig });
  const [dod, setDod] = useState<string[]>([]);
  const [novo, setNovo] = useState("");
  const [prefixo, setPrefixo] = useState("DEV");
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (!q.data) return;
    setDod(q.data.dod_padrao);
    setPrefixo(q.data.prefixo_codigo);
    setToken(q.data.github_token ?? "");
    setEmail(q.data.email_status ?? "");
  }, [q.data]);

  const salvar = async (fn: () => Promise<void>, msg: string) => {
    await fn();
    await qc.invalidateQueries({ queryKey: ["config"] });
    toast.success(msg);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Secao titulo="Definição de pronto padrão">
        <p className="mb-3 text-sm text-muted-foreground">
          Copiada para cada projeto novo. O projeto só conta como entregue com todos os itens marcados, mesmo que o cartão já esteja em
          “Concluído”. Cada projeto pode acrescentar itens próprios.
        </p>
        <ul className="space-y-1.5">
          {dod.map((d, i) => (
            <li key={i} className="group flex items-center gap-2 text-sm">
              <GripVertical className="h-4 w-4 text-gray-700" />
              <Input
                value={d}
                disabled={!podeEditar}
                onChange={(e) => setDod(dod.map((x, j) => (j === i ? e.target.value : x)))}
                className="h-8"
              />
              {podeEditar && (
                <button aria-label="Remover item" onClick={() => setDod(dod.filter((_, j) => j !== i))}>
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {podeEditar && (
          <>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (novo.trim()) setDod([...dod, novo.trim()]);
                setNovo("");
              }}
            >
              <Input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Novo item" className="h-9" />
              <Button size="sm" variant="secondary" type="submit"><Plus /></Button>
            </form>
            <div className="mt-4 flex gap-2">
              <Button size="sm" onClick={() => salvar(() => salvarConfig("dod_padrao", dod.filter((x) => x.trim())), "Definição de pronto salva")}>
                Salvar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDod(DOD_PADRAO)}>
                Restaurar sugestão
              </Button>
            </div>
          </>
        )}
      </Secao>

      <div className="space-y-6">
        <Secao titulo="Código dos projetos">
          <Label className="text-xs text-muted-foreground">Prefixo (aparece em cartões, branches e PRs: {prefixo}-12)</Label>
          <div className="mt-2 flex gap-2">
            <Input value={prefixo} disabled={!podeEditar} onChange={(e) => setPrefixo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} className="w-32" />
            {podeEditar && (
              <Button size="sm" variant="secondary" onClick={() => salvar(() => salvarConfig("prefixo_codigo", prefixo || "DEV"), "Prefixo salvo")}>
                Salvar
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Vale para projetos novos; os existentes mantêm o código.</p>
        </Secao>

        <Secao titulo="GitHub">
          <p className="mb-3 text-sm text-muted-foreground">
            O projeto procura pull requests que tenham o código (ex.: DEV-12) no título ou na branch. Repositórios públicos funcionam sem token;
            para privados, crie um token “fine-grained” só com leitura de Pull requests.
          </p>
          <Label className="text-xs text-muted-foreground">Token do GitHub (opcional)</Label>
          <div className="mt-2 flex gap-2">
            <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" />
            <Button size="sm" variant="secondary" onClick={() => salvar(() => salvarConfig("github_token", token.trim() || null), "Token salvo neste navegador")}>
              Salvar
            </Button>
          </div>
          <p className="mt-2 text-xs text-amber-300/80">
            Modo teste: o token fica salvo só neste navegador e entra no backup exportado. Quando houver servidor, ele deve ficar lá.
          </p>
        </Secao>

        <Secao titulo="Status semanal">
          <Label className="text-xs text-muted-foreground">Destinatário padrão do e-mail (gestão, lista do time…)</Label>
          <div className="mt-2 flex gap-2">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="gestao-ti@…" />
            <Button size="sm" variant="secondary" onClick={() => salvar(() => salvarConfig("email_status", email.trim() || null), "Destinatário salvo")}>
              Salvar
            </Button>
          </div>
        </Secao>
      </div>
    </div>
  );
}
