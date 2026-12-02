/**
 * Esquema do banco local (espelha os SQL do kanban-core + módulos do Portal DEV).
 * Serve para: defaults de colunas, chaves estrangeiras (embeds estilo PostgREST),
 * cascata em delete e unicidade. Quando migrar para Supabase, este arquivo vira SQL.
 */

type Fk = { table: string; onDelete: "cascade" | "set null" };

export type TableDef = {
  /** Colunas com valor padrão (função para valores dinâmicos). */
  defaults?: Record<string, unknown | (() => unknown)>;
  fks?: Record<string, Fk>;
  /** Combinações únicas (além de `id`). */
  unique?: string[][];
  /** Chave primária composta (tabelas de junção sem `id`). */
  pk?: string[];
  hasUpdatedAt?: boolean;
};

const now = () => new Date().toISOString();
const cascade = (table: string): Fk => ({ table, onDelete: "cascade" });
const setNull = (table: string): Fk => ({ table, onDelete: "set null" });

export const SCHEMA: Record<string, TableDef> = {
  // ---------------------------------------------------------------- pessoas
  profiles: {
    defaults: { avatar_url: null, papel: "dev", cargo: null, ativo: true, capacidade: 2 },
    hasUpdatedAt: true,
  },

  // ---------------------------------------------------------------- kanban
  teams: {
    defaults: { descricao: null, cor: "#1b1464", created_by: null },
    fks: { created_by: setNull("profiles") },
    unique: [["slug"]],
    hasUpdatedAt: true,
  },
  team_members: {
    defaults: { role: "member" },
    fks: { team_id: cascade("teams"), profile_id: cascade("profiles") },
    unique: [["team_id", "profile_id"]],
  },
  boards: {
    defaults: { descricao: null, background: "preto", archived: false, created_by: null },
    fks: { team_id: cascade("teams"), created_by: setNull("profiles") },
    hasUpdatedAt: true,
  },
  board_lists: {
    defaults: { posicao: 0, archived: false, cor: null },
    fks: { board_id: cascade("boards") },
    hasUpdatedAt: true,
  },
  cards: {
    defaults: {
      descricao: null,
      posicao: 0,
      due_at: null,
      start_at: now,
      cover_url: null,
      archived: false,
      completed_at: null,
      created_by: null,
      empresa_id: null,
    },
    fks: {
      board_id: cascade("boards"),
      list_id: cascade("board_lists"),
      created_by: setNull("profiles"),
    },
    hasUpdatedAt: true,
  },
  card_members: {
    fks: { card_id: cascade("cards"), profile_id: cascade("profiles") },
    unique: [["card_id", "profile_id"]],
  },
  board_labels: {
    defaults: { cor: "#5BA4CF", emoji: null },
    fks: { board_id: cascade("boards") },
  },
  card_labels: {
    fks: { card_id: cascade("cards"), label_id: cascade("board_labels") },
    pk: ["card_id", "label_id"],
  },
  card_checklists: {
    defaults: { titulo: "Checklist", posicao: 0 },
    fks: { card_id: cascade("cards") },
    hasUpdatedAt: true,
  },
  card_checklist_items: {
    defaults: {
      concluido: false,
      posicao: 0,
      assignee_id: null,
      started_at: null,
      completed_at: null,
      due_at: null,
    },
    fks: { checklist_id: cascade("card_checklists"), assignee_id: setNull("profiles") },
    hasUpdatedAt: true,
  },
  card_comments: {
    defaults: { parent_id: null },
    fks: {
      card_id: cascade("cards"),
      author_id: cascade("profiles"),
      parent_id: setNull("card_comments"),
    },
    hasUpdatedAt: true,
  },
  card_attachments: {
    defaults: { storage_path: null, mime_type: null, tamanho: null, uploaded_by: null },
    fks: { card_id: cascade("cards"), uploaded_by: setNull("profiles") },
  },
  board_view_prefs: {
    defaults: { personal_lists: () => [], placements: () => ({}) },
    fks: { board_id: cascade("boards"), profile_id: cascade("profiles") },
    pk: ["board_id", "profile_id"],
    hasUpdatedAt: true,
  },
  empresas: { defaults: { logo_url: null } },
  card_empresas: {
    fks: { card_id: cascade("cards"), empresa_id: cascade("empresas") },
    pk: ["card_id", "empresa_id"],
  },
  notifications: {
    defaults: { read_at: null, preview: "", comment_id: null, link: null, card_id: null, board_id: null },
    fks: {
      recipient_id: cascade("profiles"),
      actor_id: cascade("profiles"),
      card_id: cascade("cards"),
      board_id: cascade("boards"),
    },
  },

  // ---------------------------------------------------------------- ideias / aprovação
  workflow_etapas: {
    defaults: {
      descricao: null,
      posicao: 0,
      aprovadores: () => [],
      papeis: () => [],
      regra: "qualquer",
      exige_parecer: true,
      cor: "#2b2296",
    },
    hasUpdatedAt: true,
  },
  ideias: {
    defaults: {
      problema: "",
      proposta: "",
      beneficio: "",
      areas: () => [],
      esforco: "M",
      tags: () => [],
      links: () => [],
      status: "rascunho",
      etapa_id: null,
      projeto_id: null,
      aprovacoes_etapa: () => [],
      valor: 3,
      urgencia: 3,
    },
    fks: {
      autor_id: setNull("profiles"),
      etapa_id: setNull("workflow_etapas"),
      projeto_id: setNull("projetos"),
    },
    hasUpdatedAt: true,
  },
  ideia_eventos: {
    defaults: { etapa_id: null, texto: null },
    fks: {
      ideia_id: cascade("ideias"),
      autor_id: setNull("profiles"),
      etapa_id: setNull("workflow_etapas"),
    },
  },

  // ---------------------------------------------------------------- projetos
  projetos: {
    defaults: {
      descricao: "",
      ideia_id: null,
      prioridade: "media",
      responsavel_id: null,
      previsao: null,
      status: "fila",
      posicao: 0,
      card_id: null,
      board_id: null,
      repositorio: null,
      tags: () => [],
      entregue_em: null,
      iniciado_em: null,
      codigo: null,
      valor: 3,
      urgencia: 3,
      esforco: "M",
      solicitante: null,
      solicitante_email: null,
      area: null,
      sistema_ids: () => [],
      criterios_pronto: () => [],
      horas_previstas: null,
    },
    fks: {
      ideia_id: setNull("ideias"),
      responsavel_id: setNull("profiles"),
      card_id: setNull("cards"),
      board_id: setNull("boards"),
      created_by: setNull("profiles"),
    },
    hasUpdatedAt: true,
  },

  marcos: {
    defaults: { data_prevista: null, data_real: null, descricao: null, posicao: 0 },
    fks: { projeto_id: cascade("projetos") },
    hasUpdatedAt: true,
  },
  apontamentos: {
    defaults: { descricao: null, card_id: null },
    fks: { projeto_id: cascade("projetos"), profile_id: setNull("profiles"), card_id: setNull("cards") },
  },

  // ---------------------------------------------------------------- conhecimento
  sistemas: {
    defaults: {
      sigla: null,
      descricao: "",
      tecnologias: () => [],
      responsavel_id: null,
      repositorio: null,
      url_producao: null,
      servidor: null,
      criticidade: "media",
      status: "ativo",
      integracoes: () => [],
      area: null,
    },
    fks: { responsavel_id: setNull("profiles") },
    hasUpdatedAt: true,
  },
  decisoes: {
    defaults: {
      status: "proposta",
      contexto: "",
      decisao: "",
      alternativas: "",
      consequencias: "",
      projeto_id: null,
      sistema_id: null,
      substituida_por: null,
      tags: () => [],
    },
    fks: {
      projeto_id: setNull("projetos"),
      sistema_id: setNull("sistemas"),
      autor_id: setNull("profiles"),
      substituida_por: setNull("decisoes"),
    },
    hasUpdatedAt: true,
  },
  padroes: {
    defaults: { categoria: "Código", conteudo: "", tags: () => [], posicao: 0 },
    fks: { autor_id: setNull("profiles") },
    hasUpdatedAt: true,
  },

  // ---------------------------------------------------------------- equipe / ritos
  ritos: {
    defaults: {
      tipo: "encontro",
      pauta: "",
      ata: "",
      participantes: () => [],
      acoes: () => [],
      aula_id: null,
      projeto_id: null,
      status: "agendado",
    },
    fks: { aula_id: setNull("aulas"), projeto_id: setNull("projetos"), created_by: setNull("profiles") },
    hasUpdatedAt: true,
  },
  ausencias: {
    defaults: { motivo: "Férias" },
    fks: { profile_id: cascade("profiles") },
  },
  /** Chave/valor de configuração do portal (DoD padrão, GitHub, Teams…). */
  config: {
    pk: ["chave"],
    hasUpdatedAt: true,
  },

  // ---------------------------------------------------------------- conteúdo
  trilhas: {
    defaults: { descricao: "", cor: "#1b1464", icone: "📚", posicao: 0 },
    fks: { created_by: setNull("profiles") },
    hasUpdatedAt: true,
  },
  aulas: {
    defaults: {
      descricao: "",
      video_url: null,
      data_encontro: null,
      palestrantes: () => [],
      duracao_min: null,
      tags: () => [],
      posicao: 0,
      projeto_id: null,
    },
    fks: {
      trilha_id: cascade("trilhas"),
      created_by: setNull("profiles"),
      projeto_id: setNull("projetos"),
    },
    hasUpdatedAt: true,
  },
  aula_materiais: {
    defaults: { storage_path: null, url: null, mime_type: null, tamanho: null },
    fks: { aula_id: cascade("aulas") },
  },
  aula_progresso: {
    fks: { aula_id: cascade("aulas"), profile_id: cascade("profiles") },
    unique: [["aula_id", "profile_id"]],
  },
  aula_comentarios: {
    fks: { aula_id: cascade("aulas"), autor_id: setNull("profiles") },
  },

  // ---------------------------------------------------------------- mural
  atividades: {
    defaults: { descricao: null, link: null, ref_id: null },
    fks: { autor_id: setNull("profiles") },
  },
};

export function tableDef(table: string): TableDef {
  return SCHEMA[table] ?? {};
}
