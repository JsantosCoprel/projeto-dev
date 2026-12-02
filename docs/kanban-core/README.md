# Kanban Core — export Coprel

Pacote com o modelo de **Quadros** (Kanban) usado no Sistema de Marketing Coprel,
para reaplicar em outro projeto React + Vite + TypeScript + Supabase.

## Conteúdo

```
supabase/          SQL (ordem abaixo)
src/lib/           lógica pura (posição, filtros, tipos)
src/services/      kanbanService.ts — I/O Supabase
src/components/kanban/  UI do quadro e detalhe do card
src/pages/         Quadros.tsx + BoardKanban.tsx
docs/prompts/      notas de DnD
package-deps.json  dependências npm sugeridas
```

## Ordem do SQL (Supabase SQL Editor)

**Núcleo (obrigatório)**
1. `kanban-p1.sql` — teams, boards, lists, cards, members, RLS
2. `kanban-card-detail.sql` — labels, checklists, comments

**Recomendado**
3. `kanban-checklist-tempos.sql` — responsável + Iniciar/tempos
4. `kanban-checklist-prazo.sql` — prazo no item
5. `kanban-anexos.sql` → `kanban-anexos-privado.sql`
6. `kanban-listas-cor.sql`
7. `kanban-card-start-at-criar.sql`

**Opcional**
- `kanban-card-empresa.sql` / `kanban-card-empresas.sql`
- `kanban-listas-pessoais.sql`
- `kanban-comment-replies.sql`
- `kanban-notificacoes.sql` / `kanban-mentions-realtime.sql` / `kanban-checklist-ready-notify.sql`
- `kanban-membros-todos.sql` / `kanban-card-shared.sql`

Pré-requisito: tabela `public.profiles` (id = auth.users) e usuário autenticado para RLS.

## Rotas

```
/quadros                 → Quadros
/quadros/board/:boardId  → BoardKanban   (?card=uuid abre o detalhe)
```

## Como encaixar

1. Instale as deps de `package-deps.json` (+ shadcn/ui listado em `peerUi`).
2. Copie `src/` mantendo os paths `@/` (ou ajuste imports).
3. Garanta `src/integrations/supabase/client.ts` (`createClient`) e types.
4. Aplique o SQL na ordem.
5. Crie 1 team + `team_members` + 1 board + listas (ex.: A fazer / Em andamento / Concluído).
6. Remova ou no-op o que for cola Coprel:
   - `sincronizarDemandaDoCard` no service (Demandas/Fluxo)
   - `EmpresaContext` / empresas no card (se o destino não tiver)
   - notificações canônicas do sino

## Conceitos-chave

- **Posição:** `midPosition` em `lib/kanban.ts` (gaps numéricos estilo Trello).
- **Concluir:** mover para lista cujo nome casa `conclu|feito|done|publicado|saiu` **e** setar `completed_at`.
- **DnD:** `@dnd-kit` — ver `docs/prompts/kanban-drag-fluidez.md`.
- **Service layer:** páginas usam `kanbanService`, não `supabase.from` direto.

## Aviso

Este export é **código-fonte colado do monólito Coprel**, não um pacote npm isolado.
Vai precisar adaptar imports (`@/contexts/EmpresaContext`, navegação, AuthContext, etc.)
no projeto destino. O núcleo de dados + service + componentes de kanban está aqui.
