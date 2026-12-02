# Portal DEV · Coprel

Sistema para o time de desenvolvimento acompanhar, num lugar só:

| Módulo | O que faz |
| --- | --- |
| **Início** | Mural com tudo que acontece (ideias, aprovações, projetos, conteúdos), pendências suas e indicadores. |
| **Ideias** | Qualquer pessoa propõe. A ideia passa pelas **etapas de aprovação configuráveis** (aprovar / devolver para ajuste / reprovar, sempre com parecer). Aprovada na última etapa, vira projeto na fila. |
| **Fila de projetos** | Ordem oficial de desenvolvimento (arrastar para repriorizar — coordenação/admin). "Iniciar desenvolvimento" cria o cartão no quadro; cartão em "Concluído" marca o projeto como entregue. |
| **Quadros** | Kanban de processos — mesmo código do `kanban-core` (Sistema de Marketing): listas, cartões, etiquetas, checklists com responsável e tempos, comentários com menções, anexos, filtros, etapas pessoais. |
| **Conteúdo** | Trilhas → conteúdos (gravações de encontros, processos, padrões). Vídeo por link (YouTube, Teams/Stream/SharePoint, Drive, Loom, Vimeo, mp4), materiais até 10 MB, "assistido", progresso, discussão. |
| **Roadmap** | Linha do tempo por trimestre com projetos e marcos. |
| **Ritos** | Daily, planejamento, retrospectiva e Encontro DEV com pauta-modelo e ata; ações viram cartões no quadro e a ata vira conteúdo. |
| **Sistemas** | Catálogo: tecnologia, responsável, servidor, repositório, criticidade e integrações entre sistemas. |
| **Decisões** | Registro de decisões técnicas (ADR-001…): contexto, decisão, alternativas, consequências. |
| **Padrões** | Biblioteca viva: Git, code review, código, deploy, segurança. |
| **Equipe** | Capacidade por pessoa (alerta de sobrecarga), férias e ausências. |
| **Indicadores** | Ideia → entrega, tempo de desenvolvimento, taxa de aprovação, entregas por mês, tempo por etapa, horas previstas × registradas. |
| **Status semanal** | Resumo dos últimos 7 dias pronto para copiar, mandar por e-mail ou colar no Teams. |
| **Configurações** | Etapas do fluxo de aprovação, pessoas e papéis, definição de pronto padrão, prefixo do código, GitHub, backup. |

### Governança dos projetos

- **Código** `DEV-n` em cada projeto — aparece no cartão e no nome da branch (`feat/DEV-12-…`).
- **Pontuação** = (valor × urgência) ÷ esforço, definida já na ideia; a fila pode ser ordenada por ela.
- **Definição de pronto**: checklist copiado da configuração; o projeto só conta como entregue com ele completo, mesmo com o cartão em "Concluído".
- **Solicitante e área dona**, com e-mail de atualização pronto.
- **Marcos**, **apontamento de horas** (somado ao tempo medido pelo "Iniciar" do checklist do cartão) e **sistemas impactados**.
- **GitHub**: lista os PRs com o código do projeto e sugere mover o cartão (PR aberto → Revisão; mesclado → Concluído). Repositório privado precisa de token.
- **Busca global** `Ctrl+K` em projetos, ideias, cartões, conteúdos, decisões, sistemas, padrões e ritos.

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
