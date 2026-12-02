import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Pedido = {
  mensagem: string;
  titulo: string;
  confirmarLabel: string;
  destrutivo: boolean;
  resolve: (ok: boolean) => void;
};

let abrir: ((p: Pedido) => void) | null = null;

/** Confirmação assíncrona: `if (!(await confirmar("Excluir?"))) return;` */
export function confirmar(
  mensagem: string,
  opts?: { titulo?: string; confirmarLabel?: string; destrutivo?: boolean },
): Promise<boolean> {
  return new Promise((resolve) => {
    const pedido: Pedido = {
      mensagem,
      titulo: opts?.titulo ?? "Confirmar",
      confirmarLabel: opts?.confirmarLabel ?? "Confirmar",
      destrutivo: opts?.destrutivo ?? true,
      resolve,
    };
    if (abrir) abrir(pedido);
    else resolve(window.confirm(mensagem));
  });
}

/** Montado uma vez no App. */
export function ConfirmHost() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  useEffect(() => {
    abrir = setPedido;
    return () => {
      abrir = null;
    };
  }, []);
  const fechar = (ok: boolean) => {
    pedido?.resolve(ok);
    setPedido(null);
  };
  return (
    <Dialog open={!!pedido} onOpenChange={(o) => !o && fechar(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{pedido?.titulo}</DialogTitle>
          <DialogDescription className="whitespace-pre-line">{pedido?.mensagem}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => fechar(false)}>
            Cancelar
          </Button>
          <Button variant={pedido?.destrutivo ? "destructive" : "default"} onClick={() => fechar(true)} autoFocus>
            {pedido?.confirmarLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
