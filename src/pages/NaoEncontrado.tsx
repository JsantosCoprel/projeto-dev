import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState, PageShell } from "@/components/shell";
import { Compass } from "lucide-react";

export default function NaoEncontrado() {
  return (
    <PageShell>
      <EmptyState
        icon={<Compass />}
        title="Página não encontrada"
        description="O link pode estar errado ou o item foi removido."
        action={
          <Button asChild>
            <Link to="/">Voltar ao início</Link>
          </Button>
        }
      />
    </PageShell>
  );
}
