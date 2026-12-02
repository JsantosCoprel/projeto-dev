import type { Empresa } from "@/lib/empresas";
import { cn } from "@/lib/utils";

/** Mantido por compatibilidade com o kanban-core; empresas estão desligadas no Portal DEV. */
export function EmpresaLogo({
  empresa,
  className,
  imgClassName,
  title,
}: {
  empresa: Empresa;
  className?: string;
  imgClassName?: string;
  title?: string;
  tone?: string;
}) {
  return (
    <span
      title={title ?? empresa.nome}
      className={cn("inline-flex items-center justify-center overflow-hidden text-[9px] font-bold", className)}
    >
      {empresa.logo_url ? (
        <img src={empresa.logo_url} alt={empresa.nome} className={cn("object-contain", imgClassName)} />
      ) : (
        (empresa.sigla || empresa.nome).slice(0, 2).toUpperCase()
      )}
    </span>
  );
}
