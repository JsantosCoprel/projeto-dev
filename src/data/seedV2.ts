/**
 * Dados de exemplo dos módulos de governança/conhecimento/gestão e migração
 * de dados antigos (código DEV-n, pontuação e definição de pronto nos projetos).
 */
import { supabase } from "@/integrations/supabase/client";
import { localDb } from "@/data/localDb";
import { DOD_PADRAO } from "@/services/configService";

const P = {
  admin: "00000000-0000-4000-8000-00000000a001",
  coord: "00000000-0000-4000-8000-00000000a002",
  bruno: "00000000-0000-4000-8000-00000000a003",
  diego: "00000000-0000-4000-8000-00000000a004",
  elisa: "00000000-0000-4000-8000-00000000a005",
};

const dias = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
const data = (n: number) => dias(n).slice(0, 10);

/** Projetos antigos ganham código, pontuação e checklist de pronto. Idempotente. */
export async function migrarProjetosV2() {
  const { data: projetos } = await supabase.from("projetos").select("*").order("created_at");
  let n = Math.max(0, ...((projetos ?? []) as any[]).map((p) => Number(p.codigo?.split("-")[1]) || 0));
  for (const p of (projetos ?? []) as any[]) {
    const patch: Record<string, unknown> = {};
    if (!p.codigo) patch.codigo = `DEV-${++n}`;
    if (!Array.isArray(p.criterios_pronto) || !p.criterios_pronto.length)
      patch.criterios_pronto = DOD_PADRAO.map((texto, i) => ({
        id: `dod-${i}`,
        texto,
        feito: p.status === "entregue",
        por: p.status === "entregue" ? p.responsavel_id : null,
        em: p.status === "entregue" ? p.entregue_em : null,
      }));
    if (p.valor == null) patch.valor = 3;
    if (p.urgencia == null) patch.urgencia = 3;
    if (!p.esforco) patch.esforco = "M";
    if (!Array.isArray(p.sistema_ids)) patch.sistema_ids = [];
    if (Object.keys(patch).length) await supabase.from("projetos").update(patch).eq("id", p.id);
  }
  const { data: ideias } = await supabase.from("ideias").select("id, valor");
  for (const i of (ideias ?? []) as any[]) if (i.valor == null) await supabase.from("ideias").update({ valor: 3, urgencia: 3 }).eq("id", i.id);
}

/** Exemplo para os módulos novos — só quando a base é a de exemplo e os módulos estão vazios. */
export async function seedConhecimento() {
  const ehBaseExemplo = localDb.rows("profiles").some((p) => p.id === P.admin);
  if (!ehBaseExemplo || localDb.rows("sistemas").length) return;

  // ------------------------------------------------------------ sistemas
  const { data: sis } = await supabase
    .from("sistemas")
    .insert([
      { nome: "Portal do Associado", sigla: "PORTAL", descricao: "Site onde o associado consulta faturas, consumo e abre solicitações.", tecnologias: ["React", "Node.js", "PostgreSQL"], responsavel_id: P.diego, servidor: "Cluster web DMZ", url_producao: "https://portal.exemplo.coprel", criticidade: "critica", status: "ativo", area: "Atendimento" },
      { nome: "ERP Comercial", sigla: "ERP", descricao: "Faturamento, cadastro de unidades consumidoras e cobrança.", tecnologias: ["Oracle", "PL/SQL"], responsavel_id: P.elisa, servidor: "Datacenter interno", criticidade: "critica", status: "legado", area: "Comercial" },
      { nome: "App do Leiturista", sigla: "LEIT", descricao: "App Android usado em campo para registrar leituras de medidores.", tecnologias: ["Kotlin", "SQLite"], responsavel_id: P.diego, criticidade: "alta", status: "ativo", area: "Operação" },
      { nome: "Integrador de Leituras", sigla: "INTLEI", descricao: "Serviço que recebe as leituras do app e envia ao ERP.", tecnologias: [".NET", "RabbitMQ"], responsavel_id: P.elisa, servidor: "VM integracoes-01", criticidade: "alta", status: "em_construcao", area: "Operação" },
      { nome: "Portal Interno", sigla: "INTRA", descricao: "Sistemas internos com login único (SSO).", tecnologias: ["React", "Azure AD"], responsavel_id: P.bruno, criticidade: "media", status: "ativo", area: "TI" },
    ])
    .select("id, sigla");
  const S = Object.fromEntries(((sis ?? []) as { id: string; sigla: string }[]).map((s) => [s.sigla, s.id]));
  await supabase.from("sistemas").update({ integracoes: [S.ERP] }).eq("id", S.PORTAL);
  await supabase.from("sistemas").update({ integracoes: [S.INTLEI] }).eq("id", S.LEIT);
  await supabase.from("sistemas").update({ integracoes: [S.ERP] }).eq("id", S.INTLEI);

  // ------------------------------------------------------------ projetos: dados de governança
  const { data: projetos } = await supabase.from("projetos").select("id, titulo");
  const porTitulo = (t: string) => ((projetos ?? []) as any[]).find((p) => p.titulo.startsWith(t))?.id as string | undefined;
  const patch = async (t: string, v: Record<string, unknown>) => {
    const id = porTitulo(t);
    if (id) await supabase.from("projetos").update(v).eq("id", id);
    return id;
  };
  const portal = await patch("Portal do Associado", { valor: 5, urgencia: 4, esforco: "G", solicitante: "Gerência de Atendimento", area: "Atendimento", sistema_ids: [S.PORTAL, S.ERP], horas_previstas: 160, repositorio: "https://github.com/exemplo/portal-associado" });
  const integ = await patch("Integração leituras", { valor: 5, urgencia: 5, esforco: "G", solicitante: "Coordenação de Operação", area: "Operação", sistema_ids: [S.LEIT, S.INTLEI, S.ERP], horas_previstas: 220 });
  await patch("Painel de indicadores", { valor: 3, urgencia: 2, esforco: "M", solicitante: "Gerência de Atendimento", area: "Atendimento" });
  await patch("Notificações por WhatsApp", { valor: 4, urgencia: 3, esforco: "G", solicitante: "Comunicação", area: "Comunicação", sistema_ids: [S.PORTAL] });
  await patch("Login único", { valor: 3, urgencia: 3, esforco: "M", sistema_ids: [S.INTRA] });

  if (portal) {
    await supabase.from("marcos").insert([
      { projeto_id: portal, titulo: "Layout aprovado", data_prevista: data(-10), data_real: data(-9) },
      { projeto_id: portal, titulo: "Piloto com 50 associados", data_prevista: data(5) },
      { projeto_id: portal, titulo: "Lançamento para todos", data_prevista: data(25) },
    ]);
    await supabase.from("apontamentos").insert([
      { projeto_id: portal, profile_id: P.diego, data: data(-6), minutos: 360, descricao: "Tela de listagem de faturas" },
      { projeto_id: portal, profile_id: P.bruno, data: data(-5), minutos: 300, descricao: "Endpoint paginado" },
      { projeto_id: portal, profile_id: P.diego, data: data(-2), minutos: 240, descricao: "Ajustes de layout pós-review" },
    ]);
  }
  if (integ) {
    await supabase.from("marcos").insert([
      { projeto_id: integ, titulo: "Contrato da API com o ERP", data_prevista: data(3) },
      { projeto_id: integ, titulo: "Homologação em campo", data_prevista: data(18) },
    ]);
    await supabase.from("apontamentos").insert([{ projeto_id: integ, profile_id: P.elisa, data: data(-1), minutos: 420, descricao: "Modelagem da fila e mensagens" }]);
  }

  // ------------------------------------------------------------ decisões
  await supabase.from("decisoes").insert([
    {
      numero: 1,
      titulo: "Gerar PDF de faturas de forma assíncrona (fila)",
      status: "aceita",
      contexto: "Gerar a 2ª via em PDF na hora da requisição levava até 12 s nos horários de pico e derrubava o portal.",
      decisao: "A geração vai para uma fila; o portal mostra 'gerando' e libera o download quando o arquivo fica pronto.",
      alternativas: "Aumentar o servidor (resolve só no curto prazo); pré-gerar todos os PDFs no fechamento (muito armazenamento).",
      consequencias: "Mais um componente para manter (fila). Experiência melhor e portal estável no pico.",
      projeto_id: portal ?? null,
      sistema_id: S.PORTAL,
      autor_id: P.bruno,
      tags: ["arquitetura", "performance"],
      created_at: dias(-8),
    },
    {
      numero: 2,
      titulo: "RabbitMQ como mensageria das integrações",
      status: "aceita",
      contexto: "Integrações ponto a ponto com o ERP falham quando o ERP está em manutenção e perdem dados.",
      decisao: "Toda integração nova publica mensagens no RabbitMQ; consumidores fazem retry com backoff.",
      alternativas: "Kafka (mais pesado para o volume atual); tabela de staging no Oracle (acoplamento).",
      consequencias: "Time precisa monitorar filas. Nenhuma leitura se perde durante janelas de manutenção.",
      projeto_id: integ ?? null,
      sistema_id: S.INTLEI,
      autor_id: P.elisa,
      tags: ["integração"],
      created_at: dias(-4),
    },
    {
      numero: 3,
      titulo: "Padronizar front-end em React + TypeScript",
      status: "proposta",
      contexto: "Hoje há telas em jQuery, Angular e React; cada manutenção exige uma especialidade diferente.",
      decisao: "Sistemas novos e reescritas usam React + TypeScript com a biblioteca de componentes do time.",
      alternativas: "Manter livre escolha por projeto.",
      consequencias: "Curva de aprendizado para quem vem de Angular; ganho de reuso.",
      autor_id: P.diego,
      tags: ["front-end", "padrões"],
      created_at: dias(-1),
    },
  ]);

  // ------------------------------------------------------------ padrões
  await supabase.from("padroes").insert([
    {
      titulo: "Nomes de branch e commits",
      categoria: "Git e versionamento",
      autor_id: P.coord,
      tags: ["git"],
      conteudo:
        "<p>Toda branch começa com o tipo e o <strong>código do projeto</strong>, para o portal ligar o pull request ao projeto automaticamente.</p><ul><li><code>feat/DEV-12-tela-faturas</code> — funcionalidade</li><li><code>fix/DEV-12-timeout-relatorio</code> — correção</li><li><code>chore/DEV-12-atualiza-libs</code> — manutenção</li></ul><p>Commits no padrão <em>Conventional Commits</em>: <code>feat: adiciona filtro por UC</code>.</p>",
    },
    {
      titulo: "Checklist de code review",
      categoria: "Code review",
      autor_id: P.bruno,
      tags: ["review"],
      conteudo:
        "<ul data-type=\"taskList\"><li>O PR resolve só o que o título diz</li><li>Nomes claros, sem código comentado</li><li>Erros tratados e logados</li><li>Sem senha ou chave no código</li><li>Testes para a regra de negócio nova</li><li>README/Padrões atualizados se mudou o jeito de fazer</li></ul><p>Comente o código, não a pessoa. Sugestões opcionais começam com <strong>nit:</strong>.</p>",
    },
    {
      titulo: "Estrutura de projeto React",
      categoria: "Código",
      autor_id: P.diego,
      tags: ["react"],
      conteudo:
        "<pre><code>src/\n  pages/        telas (rotas)\n  components/   componentes reutilizáveis\n  services/     acesso a API e regras\n  lib/          funções puras\n</code></pre><p>Páginas nunca chamam a API direto: sempre via <code>services</code>.</p>",
    },
    {
      titulo: "Janela de deploy e rollback",
      categoria: "Deploy e infraestrutura",
      autor_id: P.elisa,
      tags: ["deploy"],
      conteudo:
        "<p>Deploy em produção de terça a quinta, até 16h. Sexta e véspera de feriado só correção crítica.</p><p>Todo deploy tem plano de rollback escrito no cartão antes de começar.</p>",
    },
    {
      titulo: "Dados pessoais de associados (LGPD)",
      categoria: "Segurança",
      autor_id: P.coord,
      tags: ["lgpd", "segurança"],
      conteudo:
        "<p>CPF, endereço e telefone nunca vão para logs nem para ambientes de teste sem anonimização. Exportações com dados pessoais precisam de aprovação da coordenação.</p>",
    },
  ]);

  // ------------------------------------------------------------ ritos e ausências
  const todos = Object.values(P);
  await supabase.from("ritos").insert([
    {
      tipo: "retro",
      titulo: "Retrospectiva do trimestre",
      data: dias(-21),
      status: "realizado",
      participantes: todos,
      created_by: P.coord,
      pauta: "<ul><li>O que funcionou bem</li><li>O que pode melhorar</li><li>Ações para o próximo ciclo</li></ul>",
      ata: "<p>Bom: pareamento nas integrações. Melhorar: ideias paradas muito tempo na triagem.</p>",
      acoes: [{ id: "a1", texto: "Definir prazo máximo de 5 dias por etapa de aprovação", responsavel_id: P.coord, card_id: null }],
    },
    {
      tipo: "planejamento",
      titulo: "Planejamento do próximo ciclo",
      data: dias(2),
      status: "agendado",
      participantes: todos,
      created_by: P.coord,
      pauta: "<ul><li>Revisão da fila de projetos e pontuações</li><li>Capacidade do time no período</li><li>Compromissos do ciclo</li><li>Riscos e dependências</li></ul>",
    },
    {
      tipo: "encontro",
      titulo: "Encontro DEV #13",
      data: dias(9),
      status: "agendado",
      participantes: todos,
      created_by: P.coord,
      pauta: "<ul><li>Demo: integração de leituras</li><li>ADR-003 (React + TypeScript) para votação</li><li>Avisos</li></ul>",
    },
  ]);
  await supabase.from("ausencias").insert([
    { profile_id: P.bruno, inicio: data(12), fim: data(26), motivo: "Férias" },
    { profile_id: P.elisa, inicio: data(-1), fim: data(1), motivo: "Treinamento" },
  ]);
  await supabase.from("profiles").update({ capacidade: 1 }).eq("id", P.elisa);
  localDb.flushNow();
}
