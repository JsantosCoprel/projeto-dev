import { useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ConfirmHost } from "@/components/shell/confirmar";
import { AppLayout } from "@/components/layout/AppLayout";
import { localDb } from "@/data/localDb";
import Inicio from "@/pages/Inicio";
import Quadros from "@/pages/Quadros";
import BoardKanban from "@/pages/BoardKanban";
import Ideias from "@/pages/ideias/Ideias";
import IdeiaDetalhe from "@/pages/ideias/IdeiaDetalhe";
import Projetos from "@/pages/projetos/Projetos";
import ProjetoDetalhe from "@/pages/projetos/ProjetoDetalhe";
import Conteudo from "@/pages/conteudo/Conteudo";
import TrilhaPage from "@/pages/conteudo/TrilhaPage";
import AulaPage from "@/pages/conteudo/AulaPage";
import Configuracoes from "@/pages/config/Configuracoes";
import NaoEncontrado from "@/pages/NaoEncontrado";
import Sistemas, { SistemaDetalhe } from "@/pages/conhecimento/Sistemas";
import Decisoes, { DecisaoDetalhe } from "@/pages/conhecimento/Decisoes";
import Padroes from "@/pages/conhecimento/Padroes";
import Ritos, { RitoDetalhe } from "@/pages/equipe/Ritos";
import Equipe from "@/pages/equipe/Equipe";
import Indicadores from "@/pages/gestao/Indicadores";
import Roadmap from "@/pages/gestao/Roadmap";
import StatusSemanal from "@/pages/gestao/StatusSemanal";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false, retry: false } },
});

/** Outra aba gravou no banco local → recarrega as telas. */
function SyncEntreAbas() {
  const qc = useQueryClient();
  useEffect(() => localDb.subscribe(() => void qc.invalidateQueries()), [qc]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <AuthProvider>
          <BrowserRouter>
            <SyncEntreAbas />
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<Inicio />} />
                <Route path="ideias" element={<Ideias />} />
                <Route path="ideias/:id" element={<IdeiaDetalhe />} />
                <Route path="projetos" element={<Projetos />} />
                <Route path="projetos/:id" element={<ProjetoDetalhe />} />
                <Route path="quadros" element={<Quadros />} />
                <Route path="quadros/board/:boardId" element={<BoardKanban />} />
                <Route path="conteudo" element={<Conteudo />} />
                <Route path="conteudo/trilha/:id" element={<TrilhaPage />} />
                <Route path="conteudo/aula/:id" element={<AulaPage />} />
                <Route path="sistemas" element={<Sistemas />} />
                <Route path="sistemas/:id" element={<SistemaDetalhe />} />
                <Route path="decisoes" element={<Decisoes />} />
                <Route path="decisoes/:id" element={<DecisaoDetalhe />} />
                <Route path="padroes" element={<Padroes />} />
                <Route path="padroes/:id" element={<Padroes />} />
                <Route path="ritos" element={<Ritos />} />
                <Route path="ritos/:id" element={<RitoDetalhe />} />
                <Route path="equipe" element={<Equipe />} />
                <Route path="indicadores" element={<Indicadores />} />
                <Route path="roadmap" element={<Roadmap />} />
                <Route path="status" element={<StatusSemanal />} />
                <Route path="config" element={<Configuracoes />} />
                <Route path="*" element={<NaoEncontrado />} />
              </Route>
            </Routes>
          </BrowserRouter>
          <ConfirmHost />
          <Toaster theme="dark" richColors position="bottom-right" />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
