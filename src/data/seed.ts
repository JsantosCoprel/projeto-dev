/**
 * Dados de exemplo do modo teste (pessoas fictícias). Roda só com o banco vazio.
 * Configurações → "Restaurar dados de exemplo" apaga tudo e roda de novo.
 */
import { supabase } from "@/integrations/supabase/client";
import { localDb } from "@/data/localDb";
import { setCurrentUserId } from "@/data/session";
import { migrarProjetosV2, seedConhecimento } from "@/data/seedV2";

const P = {
  admin: "00000000-0000-4000-8000-00000000a001",
  coord: "00000000-0000-4000-8000-00000000a002",
  bruno: "00000000-0000-4000-8000-00000000a003",
  diego: "00000000-0000-4000-8000-00000000a004",
  elisa: "00000000-0000-4000-8000-00000000a005",
};

const dias = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
const dataISO = (n: number) => dias(n).slice(0, 10);

async function ins<T = any>(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): Promise<T[]> {
  const { data, error } = await supabase.from(table).insert(rows).select();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as T[];
}

/** Uma vez: quadros criados antes do tema escuro passam do fundo "navy" para "preto". */
export async function migrarTemaEscuro() {
  const KEY = "portal-dev-coprel:migracao-tema-escuro";
  if (localStorage.getItem(KEY)) return;
  await supabase.from("boards").update({ background: "preto" }).eq("background", "navy");
  localStorage.setItem(KEY, "1");
}

export async function seedSeVazio() {
  if (localDb.rows("profiles").length) return false;
  await rodarSeed();
  return true;
}

export async function rodarSeed() {
  // ------------------------------------------------------------ pessoas
  await ins("profiles", [
    { id: P.admin, nome: "Admin do Portal", email: "admin@coprel.test", papel: "admin", cargo: "Gestão de TI" },
    { id: P.coord, nome: "Carla Mendes", email: "carla@coprel.test", papel: "coordenador", cargo: "Coordenação de Desenvolvimento" },
    { id: P.bruno, nome: "Bruno Lima", email: "bruno@coprel.test", papel: "dev", cargo: "Dev Back-end" },
    { id: P.diego, nome: "Diego Rocha", email: "diego@coprel.test", papel: "dev", cargo: "Dev Front-end" },
    { id: P.elisa, nome: "Elisa Prado", email: "elisa@coprel.test", papel: "dev", cargo: "Dev Integrações / Dados" },
  ]);
  setCurrentUserId(P.admin);

  // ------------------------------------------------------------ time + quadros
  const [team] = await ins("teams", {
    nome: "Desenvolvimento",
    slug: "desenvolvimento",
    descricao: "Time de desenvolvimento de sistemas da Coprel",
    cor: "#1b1464",
    created_by: P.admin,
  });
  await ins(
    "team_members",
    [P.coord, P.bruno, P.diego, P.elisa].map((id) => ({
      team_id: team.id,
      profile_id: id,
      role: id === P.coord ? "admin" : "member",
    })),
  );

  const [devBoard] = await ins("boards", {
    team_id: team.id,
    nome: "Desenvolvimento",
    descricao: "Projetos aprovados em execução",
    background: "preto",
    created_by: P.admin,
  });
  const [procBoard] = await ins("boards", {
    team_id: team.id,
    nome: "Processos & Padrões",
    descricao: "Definição de processos, padrões de código e boas práticas do time",
    background: "preto",
    created_by: P.coord,
  });
  // Quadro de processos com etapas próprias
  await supabase.from("board_lists").delete().eq("board_id", procBoard.id);
  const procLists = await ins(
    "board_lists",
    ["Propostas", "Em definição", "Em validação com o time", "Publicado"].map((nome, i) => ({
      board_id: procBoard.id,
      nome,
      posicao: (i + 1) * 1000,
    })),
  );

  const { data: devLists } = await supabase
    .from("board_lists")
    .select("*")
    .eq("board_id", devBoard.id)
    .order("posicao");
  const L = Object.fromEntries((devLists ?? []).map((l: any) => [l.nome, l.id])) as Record<string, string>;

  const labels = await ins(
    "board_labels",
    [
      { nome: "Bug", cor: "#e5484d", emoji: "🐛" },
      { nome: "Melhoria", cor: "#3e63dd", emoji: "✨" },
      { nome: "Nova feature", cor: "#30a46c", emoji: "🚀" },
      { nome: "Débito técnico", cor: "#f76b15", emoji: "🔧" },
      { nome: "Integração", cor: "#8e4ec6", emoji: "🔗" },
    ].map((l) => ({ ...l, board_id: devBoard.id })),
  );
  const lab = Object.fromEntries(labels.map((l: any) => [l.nome, l.id])) as Record<string, string>;

  const cards = await ins("cards", [
    { board_id: devBoard.id, list_id: L["Em andamento"], titulo: "Portal do Associado — nova tela de faturas", posicao: 1000, due_at: dias(9), created_by: P.coord, descricao: "<p>Refazer a listagem de faturas com filtro por unidade consumidora e 2ª via em PDF.</p>" },
    { board_id: devBoard.id, list_id: L["A fazer"], titulo: "Integração leituras de campo → ERP", posicao: 1000, due_at: dias(20), created_by: P.coord },
    { board_id: devBoard.id, list_id: L["Revisão / QA"], titulo: "Corrigir timeout no relatório de consumo", posicao: 1000, due_at: dias(2), created_by: P.bruno },
    { board_id: devBoard.id, list_id: L["Backlog"], titulo: "Atualizar bibliotecas do app de leituristas", posicao: 1000, created_by: P.diego },
    { board_id: devBoard.id, list_id: L["Concluído"], titulo: "Login único (SSO) no portal interno", posicao: 1000, created_by: P.elisa, completed_at: dias(-3) },
    { board_id: procBoard.id, list_id: procLists[1].id, titulo: "Padrão de nomes de branch e commits", posicao: 1000, created_by: P.coord, descricao: "<p>Proposta: <code>feat/</code>, <code>fix/</code>, <code>chore/</code> + número do card. Commits no padrão Conventional Commits.</p>" },
    { board_id: procBoard.id, list_id: procLists[2].id, titulo: "Checklist de code review", posicao: 1000, created_by: P.bruno },
    { board_id: procBoard.id, list_id: procLists[0].id, titulo: "Processo de deploy em produção (janela + rollback)", posicao: 1000, created_by: P.elisa },
    { board_id: procBoard.id, list_id: procLists[3].id, titulo: "Definição de pronto (DoD) do time", posicao: 1000, created_by: P.coord },
  ]);
  await ins("card_members", [
    { card_id: cards[0].id, profile_id: P.diego },
    { card_id: cards[1].id, profile_id: P.elisa },
    { card_id: cards[2].id, profile_id: P.bruno },
    { card_id: cards[3].id, profile_id: P.diego },
    { card_id: cards[4].id, profile_id: P.elisa },
    { card_id: cards[5].id, profile_id: P.coord },
    { card_id: cards[6].id, profile_id: P.bruno },
  ]);
  await ins("card_labels", [
    { card_id: cards[0].id, label_id: lab["Nova feature"] },
    { card_id: cards[1].id, label_id: lab["Integração"] },
    { card_id: cards[2].id, label_id: lab["Bug"] },
    { card_id: cards[3].id, label_id: lab["Débito técnico"] },
    { card_id: cards[4].id, label_id: lab["Melhoria"] },
  ]);
  const [ck] = await ins("card_checklists", { card_id: cards[0].id, titulo: "Entregas", posicao: 1000 });
  await ins("card_checklist_items", [
    { checklist_id: ck.id, titulo: "Layout aprovado", concluido: true, posicao: 1000, assignee_id: P.diego },
    { checklist_id: ck.id, titulo: "Endpoint de faturas paginado", concluido: true, posicao: 2000, assignee_id: P.bruno },
    { checklist_id: ck.id, titulo: "Geração da 2ª via em PDF", concluido: false, posicao: 3000, assignee_id: P.bruno },
    { checklist_id: ck.id, titulo: "Testes com associados piloto", concluido: false, posicao: 4000, assignee_id: P.diego },
  ]);

  // ------------------------------------------------------------ fluxo de aprovação
  const etapas = await ins("workflow_etapas", [
    {
      nome: "Triagem técnica",
      descricao: "Coordenação avalia se a ideia está clara, se não duplica algo existente e estima o esforço.",
      posicao: 1000,
      papeis: ["coordenador"],
      regra: "qualquer",
      exige_parecer: true,
      cor: "#3e63dd",
    },
    {
      nome: "Arquitetura e segurança",
      descricao: "Dev sênior valida arquitetura, integrações, LGPD e impacto em sistemas existentes.",
      posicao: 2000,
      aprovadores: [P.bruno, P.elisa],
      regra: "qualquer",
      exige_parecer: true,
      cor: "#8e4ec6",
    },
    {
      nome: "Aprovação da gestão",
      descricao: "Gestão de TI aprova prioridade e entrada na fila de desenvolvimento.",
      posicao: 3000,
      papeis: ["admin"],
      regra: "qualquer",
      exige_parecer: false,
      cor: "#30a46c",
    },
  ]);

  // ------------------------------------------------------------ projetos (fila)
  const projetos = await ins("projetos", [
    {
      titulo: "Portal do Associado — nova tela de faturas",
      descricao: "<p>Nova experiência de faturas no portal, com 2ª via e histórico de consumo.</p>",
      prioridade: "alta",
      responsavel_id: P.diego,
      previsao: dataISO(9),
      status: "desenvolvimento",
      posicao: 1000,
      card_id: cards[0].id,
      board_id: devBoard.id,
      iniciado_em: dias(-6),
      tags: ["portal", "associado"],
      created_by: P.coord,
    },
    {
      titulo: "Integração leituras de campo → ERP",
      descricao: "<p>Enviar leituras coletadas pelo app direto para o ERP, sem planilha intermediária.</p>",
      prioridade: "critica",
      responsavel_id: P.elisa,
      previsao: dataISO(20),
      status: "desenvolvimento",
      posicao: 2000,
      card_id: cards[1].id,
      board_id: devBoard.id,
      iniciado_em: dias(-2),
      tags: ["integração", "erp"],
      created_by: P.coord,
    },
    {
      titulo: "Painel de indicadores de atendimento",
      descricao: "<p>Dashboard com tempo médio de atendimento e chamados por região.</p>",
      prioridade: "media",
      responsavel_id: null,
      previsao: dataISO(45),
      status: "fila",
      posicao: 3000,
      tags: ["bi"],
      created_by: P.admin,
    },
    {
      titulo: "Notificações por WhatsApp de falta de energia",
      descricao: "<p>Avisar associados afetados por desligamentos programados.</p>",
      prioridade: "alta",
      responsavel_id: P.bruno,
      previsao: dataISO(60),
      status: "fila",
      posicao: 4000,
      tags: ["associado", "comunicação"],
      created_by: P.admin,
    },
    {
      titulo: "Login único (SSO) no portal interno",
      descricao: "<p>Autenticação com a conta corporativa.</p>",
      prioridade: "media",
      responsavel_id: P.elisa,
      status: "entregue",
      posicao: 500,
      card_id: cards[4].id,
      board_id: devBoard.id,
      iniciado_em: dias(-30),
      entregue_em: dias(-3),
      created_by: P.admin,
    },
  ]);

  // ------------------------------------------------------------ ideias
  const ideias = await ins("ideias", [
    {
      titulo: "Biblioteca de componentes compartilhada entre os sistemas",
      problema: "Cada sistema tem botões, tabelas e formulários diferentes; retrabalho e visual inconsistente.",
      proposta: "Criar um pacote interno de componentes React com a identidade Coprel e documentação viva.",
      beneficio: "Menos retrabalho, telas novas mais rápidas e padrão visual único.",
      areas: ["Todos os sistemas web"],
      esforco: "G",
      tags: ["front-end", "padrões"],
      status: "em_aprovacao",
      etapa_id: etapas[0].id,
      autor_id: P.diego,
    },
    {
      titulo: "Ambiente de homologação automático por branch",
      problema: "Testar uma feature exige pedir servidor e configurar à mão.",
      proposta: "Pipeline que sobe um ambiente temporário por pull request e remove ao fazer merge.",
      beneficio: "Validação mais rápida com áreas de negócio; menos erros em produção.",
      areas: ["Infra", "DevOps"],
      esforco: "M",
      tags: ["devops", "qualidade"],
      status: "em_aprovacao",
      etapa_id: etapas[1].id,
      autor_id: P.bruno,
    },
    {
      titulo: "Chatbot de 2ª via no site",
      problema: "Muitas ligações só para pedir 2ª via.",
      proposta: "Bot no site e WhatsApp que gera a 2ª via com CPF + UC.",
      beneficio: "Reduzir ligações no call center.",
      areas: ["Atendimento"],
      esforco: "G",
      tags: ["associado"],
      status: "devolvida",
      etapa_id: etapas[0].id,
      autor_id: P.elisa,
    },
    {
      titulo: "Padronizar logs e monitoramento",
      problema: "Cada sistema loga de um jeito; difícil investigar incidentes.",
      proposta: "Formato único de log estruturado + painel central.",
      beneficio: "Diagnóstico de incidentes em minutos.",
      areas: ["Todos os sistemas"],
      esforco: "M",
      tags: ["observabilidade"],
      status: "rascunho",
      autor_id: P.bruno,
    },
    {
      titulo: "Painel de indicadores de atendimento",
      problema: "Indicadores montados em planilha toda semana.",
      proposta: "Dashboard automático alimentado pelo sistema de chamados.",
      beneficio: "Gestão acompanha em tempo real.",
      areas: ["Atendimento", "Gestão"],
      esforco: "M",
      tags: ["bi"],
      status: "aprovada",
      etapa_id: etapas[2].id,
      projeto_id: projetos[2].id,
      autor_id: P.coord,
    },
  ]);
  await supabase.from("projetos").update({ ideia_id: ideias[4].id }).eq("id", projetos[2].id);

  await ins("ideia_eventos", [
    { ideia_id: ideias[0].id, autor_id: P.diego, tipo: "criada", created_at: dias(-4) },
    { ideia_id: ideias[0].id, autor_id: P.diego, tipo: "enviada", etapa_id: etapas[0].id, created_at: dias(-4) },
    { ideia_id: ideias[0].id, autor_id: P.bruno, tipo: "comentario", texto: "Apoio! Dá para começar pelos componentes de tabela e formulário.", created_at: dias(-3) },
    { ideia_id: ideias[1].id, autor_id: P.bruno, tipo: "criada", created_at: dias(-8) },
    { ideia_id: ideias[1].id, autor_id: P.bruno, tipo: "enviada", etapa_id: etapas[0].id, created_at: dias(-8) },
    { ideia_id: ideias[1].id, autor_id: P.coord, tipo: "aprovou", etapa_id: etapas[0].id, texto: "Ideia clara, esforço M. Segue para arquitetura.", created_at: dias(-6) },
    { ideia_id: ideias[1].id, autor_id: P.coord, tipo: "avancou", etapa_id: etapas[1].id, created_at: dias(-6) },
    { ideia_id: ideias[2].id, autor_id: P.elisa, tipo: "criada", created_at: dias(-5) },
    { ideia_id: ideias[2].id, autor_id: P.elisa, tipo: "enviada", etapa_id: etapas[0].id, created_at: dias(-5) },
    { ideia_id: ideias[2].id, autor_id: P.coord, tipo: "devolveu", etapa_id: etapas[0].id, texto: "Detalhar quais canais (site, WhatsApp) e como validar identidade com segurança.", created_at: dias(-2) },
    { ideia_id: ideias[3].id, autor_id: P.bruno, tipo: "criada", created_at: dias(-1) },
    { ideia_id: ideias[4].id, autor_id: P.coord, tipo: "criada", created_at: dias(-20) },
    { ideia_id: ideias[4].id, autor_id: P.admin, tipo: "aprovada", etapa_id: etapas[2].id, created_at: dias(-12) },
  ]);

  // ------------------------------------------------------------ conteúdo
  const trilhas = await ins("trilhas", [
    { titulo: "Encontros DEV", descricao: "Gravações das reuniões quinzenais do time: demos, decisões e retrospectivas.", icone: "🎥", cor: "#1b1464", posicao: 1000, created_by: P.coord },
    { titulo: "Padrões de código", descricao: "Como escrevemos código na Coprel: estrutura de projetos, nomes, testes e revisão.", icone: "🧩", cor: "#3e63dd", posicao: 2000, created_by: P.coord },
    { titulo: "Processos do time", descricao: "Do pedido à produção: ideias, aprovação, desenvolvimento, homologação e deploy.", icone: "⚙️", cor: "#30a46c", posicao: 3000, created_by: P.admin },
    { titulo: "Onboarding", descricao: "Primeiros passos para quem chega no time de desenvolvimento.", icone: "🚀", cor: "#f76b15", posicao: 4000, created_by: P.admin },
  ]);
  const aulas = await ins("aulas", [
    { trilha_id: trilhas[0].id, titulo: "Encontro DEV #12 — demo do Portal do Associado", descricao: "<p>Demo da nova tela de faturas, discussão sobre geração de PDF no servidor e próximos passos.</p><p><strong>Decisões:</strong> usar fila para geração de PDF; piloto com 50 associados.</p>", data_encontro: dataISO(-7), palestrantes: ["Diego Rocha", "Bruno Lima"], duracao_min: 52, tags: ["demo", "portal"], posicao: 1000, projeto_id: projetos[0].id, created_by: P.coord },
    { trilha_id: trilhas[0].id, titulo: "Encontro DEV #11 — retrospectiva do trimestre", descricao: "<p>O que funcionou, o que travou e o plano para o próximo trimestre.</p>", data_encontro: dataISO(-21), palestrantes: ["Carla Mendes"], duracao_min: 45, tags: ["retro"], posicao: 2000, created_by: P.coord },
    { trilha_id: trilhas[1].id, titulo: "Estrutura padrão de um projeto React + API", descricao: "<p>Pastas, camadas (pages → services → API), nomes de arquivos e onde colocar regras de negócio.</p>", palestrantes: ["Diego Rocha"], duracao_min: 25, tags: ["react", "arquitetura"], posicao: 1000, created_by: P.diego },
    { trilha_id: trilhas[1].id, titulo: "Code review: o que olhar e como comentar", descricao: "<p>Checklist de revisão e como dar feedback objetivo.</p>", palestrantes: ["Bruno Lima"], duracao_min: 18, tags: ["review"], posicao: 2000, created_by: P.bruno },
    { trilha_id: trilhas[2].id, titulo: "Como propor uma ideia e o fluxo de aprovação", descricao: "<p>Passo a passo no Portal DEV: escrever o problema, a proposta e acompanhar as etapas até virar projeto.</p>", palestrantes: ["Carla Mendes"], duracao_min: 12, tags: ["processo", "portal"], posicao: 1000, created_by: P.admin },
    { trilha_id: trilhas[2].id, titulo: "Deploy em produção: janela, checklist e rollback", descricao: "<p>Processo atual de deploy e o que fazer se algo der errado.</p>", palestrantes: ["Elisa Prado"], duracao_min: 30, tags: ["deploy", "processo"], posicao: 2000, created_by: P.elisa },
    { trilha_id: trilhas[3].id, titulo: "Boas-vindas ao time DEV", descricao: "<p>Quem é quem, ferramentas, acessos que você precisa pedir e onde encontrar as coisas.</p>", palestrantes: ["Carla Mendes"], duracao_min: 15, tags: ["onboarding"], posicao: 1000, created_by: P.admin },
  ]);
  await ins("aula_materiais", [
    { aula_id: aulas[0].id, nome: "Ata do encontro (link)", url: "https://example.com/ata-encontro-12" },
    { aula_id: aulas[2].id, nome: "Repositório modelo (link)", url: "https://example.com/repo-modelo" },
  ]);
  await ins("aula_progresso", [
    { aula_id: aulas[0].id, profile_id: P.bruno },
    { aula_id: aulas[6].id, profile_id: P.bruno },
    { aula_id: aulas[6].id, profile_id: P.diego },
    { aula_id: aulas[2].id, profile_id: P.elisa },
  ]);
  await ins("aula_comentarios", [
    { aula_id: aulas[0].id, autor_id: P.elisa, corpo: "A parte da fila para PDF ficou bem explicada, vou reaproveitar na integração." },
  ]);

  // ------------------------------------------------------------ mural
  await ins("atividades", [
    { tipo: "projeto_entregue", modulo: "projetos", titulo: "Projeto entregue: Login único (SSO) no portal interno", link: `/projetos/${projetos[4].id}`, autor_id: P.elisa, created_at: dias(-3) },
    { tipo: "aula_publicada", modulo: "conteudo", titulo: "Novo conteúdo: Encontro DEV #12 — demo do Portal do Associado", link: `/conteudo/aula/${aulas[0].id}`, autor_id: P.coord, created_at: dias(-7) },
    { tipo: "ideia_devolvida", modulo: "ideias", titulo: "Ideia devolvida para ajuste: Chatbot de 2ª via no site", link: `/ideias/${ideias[2].id}`, autor_id: P.coord, created_at: dias(-2) },
    { tipo: "ideia_avancou", modulo: "ideias", titulo: "Ambiente de homologação automático por branch passou de Triagem técnica → Arquitetura e segurança", link: `/ideias/${ideias[1].id}`, autor_id: P.coord, created_at: dias(-6) },
    { tipo: "ideia_enviada", modulo: "ideias", titulo: "Ideia enviada para Triagem técnica: Biblioteca de componentes compartilhada entre os sistemas", link: `/ideias/${ideias[0].id}`, autor_id: P.diego, created_at: dias(-4) },
    { tipo: "projeto_iniciado", modulo: "projetos", titulo: "Desenvolvimento iniciado: Integração leituras de campo → ERP", link: `/projetos/${projetos[1].id}`, autor_id: P.coord, created_at: dias(-2) },
  ]);
  await ins("notifications", [
    { recipient_id: P.admin, actor_id: P.coord, type: "ideia_aprovacao", preview: "Painel de indicadores aprovado e na fila", link: `/projetos/${projetos[2].id}` },
  ]);
  await migrarProjetosV2();
  await seedConhecimento();
  localDb.flushNow();
}
