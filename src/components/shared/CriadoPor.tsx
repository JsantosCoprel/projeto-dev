import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

export function CriadoPor({
  userId,
  createdAt,
  className,
}: {
  userId: string | null | undefined;
  createdAt: string | null | undefined;
  className?: string;
}) {
  const { perfis } = useAuth();
  const nome = perfis.find((p) => p.id === userId)?.nome ?? "—";
  const quando = createdAt ? format(new Date(createdAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : "";
  return (
    <p className={cn("text-muted-foreground", className)}>
      Criado por <span className="font-medium text-foreground">{nome}</span>
      {quando ? ` em ${quando}` : ""}
    </p>
  );
}
