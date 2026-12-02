import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const ROWS: { label: string; kbd: string }[] = [
  { label: "Novo cartão", kbd: "N" },
  { label: "Buscar", kbd: "/" },
  { label: "Filtros", kbd: "F" },
  { label: "Só minhas", kbd: "Q" },
  { label: "Abrir atalhos", kbd: "?" },
  { label: "Mover entre colunas", kbd: "Alt + ← →" },
  { label: "Mudar a ordem", kbd: "Alt + ↑ ↓" },
  { label: "Concluir cartão", kbd: "Espaço" },
  { label: "Editar título", kbd: "E" },
  { label: "Criar vários de uma vez", kbd: "Colar linhas" },
  { label: "Fechar", kbd: "Esc" },
];

export function BoardShortcutsHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Atalhos do quadro</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
          {ROWS.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 border-b border-border py-1.5 text-sm"
            >
              <span>{r.label}</span>
              <kbd className="rounded border border-border bg-muted px-1.5 font-mono text-xs font-bold">
                {r.kbd}
              </kbd>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Entendi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
