import { useQuery } from "@tanstack/react-query";
import { Copy, Mail, MessageSquareShare, Newspaper, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { gerarStatusSemanal } from "@/services/indicadoresService";
import { lerConfig } from "@/services/configService";
import { LoadingSkeleton, PageHeader, PageShell } from "@/components/shell";
import { Secao } from "@/components/common";
import { Button } from "@/components/ui/button";
import { migalhaDaRota } from "@/config/navigation";

export default function StatusSemanal() {
  const q = useQuery({ queryKey: ["status-semanal"], queryFn: gerarStatusSemanal, staleTime: 0 });
  const cfgQ = useQuery({ queryKey: ["config"], queryFn: lerConfig });
  if (q.isLoading || !q.data) return <PageShell><LoadingSkeleton label="Montando o resumo…" /></PageShell>;
  const s = q.data;

  const copiar = async () => {
    await navigator.clipboard.writeText(s.texto);
    toast.success("Resumo copiado");
  };
  const assunto = `Status semanal DEV · ${new Date(s.ate).toLocaleDateString("pt-BR")}`;
  const mailto = `mailto:${encodeURIComponent(cfgQ.data?.email_status ?? "")}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(s.texto)}`;

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/status")}
          icon={<Newspaper />}
          title="Status semanal"
          description="Resumo dos últimos 7 dias pronto para enviar: o que entrou, o que saiu e o que travou."
          secondaryActions={
            <Button variant="ghost" size="sm" onClick={() => q.refetch()}>
              <RefreshCw /> Atualizar
            </Button>
          }
        />
      }
    >
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Num n={s.entregues.length} label="entregues" />
        <Num n={s.iniciados.length} label="iniciados" />
        <Num n={s.novasIdeias.length} label="novas ideias" />
        <Num n={s.atrasados.length} label="atrasados" alerta />
        <Num n={s.ideiasParadas.length} label="ideias paradas +7d" alerta />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Secao titulo="Mensagem">
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg border border-gray-800 bg-black p-4 font-sans text-sm leading-relaxed text-gray-200">
            {s.texto}
          </pre>
        </Secao>
        <Secao titulo="Enviar">
          <div className="grid gap-2">
            <Button onClick={copiar}>
              <Copy /> Copiar texto
            </Button>
            <Button asChild variant="outline">
              <a href={mailto}>
                <Mail /> Abrir no e-mail
              </a>
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await copiar();
                window.open("https://teams.microsoft.com/", "_blank", "noopener");
              }}
            >
              <MessageSquareShare /> Copiar e abrir o Teams
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {cfgQ.data?.email_status
              ? `E-mail vai para ${cfgQ.data.email_status}.`
              : "Defina o destinatário padrão em Configurações → Integrações."}{" "}
            Envio automático toda semana (e-mail ou canal do Teams) precisa de um servidor — entra junto com o Supabase.
          </p>
        </Secao>
      </div>
    </PageShell>
  );
}

function Num({ n, label, alerta }: { n: number; label: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl border border-gray-800/60 bg-gray-900/30 p-4">
      <p className={alerta && n > 0 ? "text-3xl font-medium text-amber-300" : "text-gradient text-3xl font-medium"}>{n}</p>
      <p className="mt-1 text-xs text-gray-400">{label}</p>
    </div>
  );
}
