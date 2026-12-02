# Módulos de compatibilidade do kanban-core

O código de `src/components/kanban`, `src/pages/Quadros.tsx`, `src/pages/BoardKanban.tsx`
e `src/services/kanbanService.ts` veio do `kanban-core.zip` (Sistema de Marketing Coprel).
Ele importava módulos do monólito que não existem aqui. Estes arquivos cumprem esse papel:

| Import original | Aqui |
| --- | --- |
| `@/contexts/AuthContext` | usuário escolhido no seletor do topo (modo teste, sem login) |
| `@/contexts/EmpresaContext`, `@/lib/empresas`, `@/components/EmpresaLogo` | desligados (lista vazia) — o portal DEV não usa empresas |
| `@/lib/notifications` | grava em `notifications` (sino do topo) |
| `@/services/slaMarketingService`, `@/services/eventoFluxoService`, `@/lib/fluxo-eventos` | no-op (eram do Marketing) |
| `@/lib/team-prefs`, `@/lib/board-view-prefs`, `@/lib/board-chrome-prefs`, `@/lib/board-card-titles` | reimplementados a partir do uso |
| `@/lib/clipboard-files`, `@/lib/tempo-util`, `@/lib/calendarDate` | reimplementados |
| `@/components/shell`, `@/components/shell/confirmar`, `@/components/shared/CriadoPor`, `@/config/navigation` | layout do portal |
