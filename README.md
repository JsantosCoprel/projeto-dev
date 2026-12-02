# Portal DEV · Coprel

Sistema para o time de desenvolvimento acompanhar, num lugar só:

| Módulo | O que faz |
| --- | --- |
| **Início** | Mural com tudo que acontece (ideias, aprovações, projetos, conteúdos), pendências suas e indicadores. |
| **Ideias** | Qualquer pessoa propõe. A ideia passa pelas **etapas de aprovação configuráveis** (aprovar / devolver para ajuste / reprovar, sempre com parecer). Aprovada na última etapa, vira projeto na fila. |
| **Fila de projetos** | Ordem oficial de desenvolvimento (arrastar para repriorizar — coordenação/admin). "Iniciar desenvolvimento" cria o cartão no quadro; cartão em "Concluído" marca o projeto como entregue. |
| **Quadros** | Kanban de processos — mesmo código do `kanban-core` (Sistema de Marketing): listas, cartões, etiquetas, checklists com responsável e tempos, comentários com menções, anexos, filtros, etapas pessoais. |
| **Conteúdo** | Trilhas → conteúdos (gravações de encontros, processos, padrões). Vídeo por link (YouTube, Teams/Stream/SharePoint, Drive, Loom, Vimeo, mp4), materiais até 10 MB, "assistido", progresso, discussão. |
| **Configurações** | Etapas do fluxo de aprovação, pessoas e papéis (dev / coordenador / admin), backup. |

## Rodar

```powershell
npm install
npm run dev
```

Abre em http://localhost:5180.

## Modo teste (atual)

- **Sem banco**: os dados ficam no navegador (localStorage; arquivos no IndexedDB, servidos pelo `public/sw-storage.js`).
  Cada navegador tem seus próprios dados. Para levar para outra máquina: *Configurações → Dados → Exportar/Importar backup*.
- **Sem login**: escolha "quem está usando" no seletor do menu lateral. Pessoas e papéis em *Configurações → Pessoas*.
- Na primeira abertura são criados dados de exemplo (pessoas fictícias). *Configurações → Dados* restaura ou zera.

## Arquitetura

```
pages/*  ──>  services/*Service.ts  ──>  integrations/supabase/client.ts  ──>  data/localDb.ts
                                          (API igual ao supabase-js)          (localStorage + IndexedDB)
```

- `src/integrations/supabase/client.ts` implementa o subconjunto do `supabase-js` usado pelo app
  (`from().select()` com embeds PostgREST, filtros, `insert/update/upsert/delete`, `storage`, `auth`).
  Por isso o `kanbanService.ts` do kanban-core roda praticamente sem mudanças.
- `src/data/schema.ts` descreve tabelas, defaults, chaves estrangeiras e cascatas (vira o SQL na migração).
- `src/data/triggers.ts` replica os triggers do SQL (listas padrão ao criar quadro, admin ao criar time…).
- Código vindo do zip: `src/components/kanban/*`, `src/pages/Quadros.tsx`, `src/pages/BoardKanban.tsx`,
  `src/services/kanbanService.ts`, `src/lib/kanban*.ts` e afins. SQL original e notas em `docs/kanban-core/`.
  O que era do Marketing (empresas, SLA, feiras) ficou desligado — veja `src/lib/compat-stubs.md`.

## Próximo passo: Supabase + login

1. Criar o projeto Supabase e aplicar o SQL do `docs/kanban-core/supabase` (ordem no README de lá) + tabelas novas
   de `src/data/schema.ts` (`workflow_etapas`, `ideias`, `ideia_eventos`, `projetos`, `trilhas`, `aulas`,
   `aula_materiais`, `aula_progresso`, `aula_comentarios`, `atividades`, coluna `link` em `notifications`, `papel` em `profiles`).
2. Trocar `src/integrations/supabase/client.ts` por `createClient(URL, ANON_KEY)` e gerar `types.ts`.
3. Trocar `src/contexts/AuthContext.tsx` por login com e-mail e senha (`supabase.auth.signInWithPassword`).
4. Mover para triggers/RLS no banco as regras que hoje estão nos services (aprovação, sincronização projeto ↔ cartão).
