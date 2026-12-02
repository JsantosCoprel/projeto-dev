/**
 * Equivalentes locais dos triggers do SQL (kanban-p1.sql, kanban-card-start-at-criar.sql).
 */
import { localDb } from "@/data/localDb";
import { registerTrigger, uuid } from "@/integrations/supabase/client";

export const LISTAS_PADRAO = ["Backlog", "A fazer", "Em andamento", "Revisão / QA", "Concluído"];

let registrado = false;

export function registrarTriggers() {
  if (registrado) return;
  registrado = true;

  // handle_new_team: criador vira admin do time
  registerTrigger("after", "teams", (team) => {
    if (!team.created_by) return;
    const rows = localDb.rows("team_members");
    if (rows.some((r) => r.team_id === team.id && r.profile_id === team.created_by)) return;
    rows.push({
      id: uuid(),
      team_id: team.id,
      profile_id: team.created_by,
      role: "admin",
      created_at: new Date().toISOString(),
    });
    localDb.touch("team_members");
  });

  // handle_new_board_lists: etapas padrão do quadro
  registerTrigger("after", "boards", (board) => {
    const rows = localDb.rows("board_lists");
    if (rows.some((r) => r.board_id === board.id)) return;
    const now = new Date().toISOString();
    LISTAS_PADRAO.forEach((nome, i) =>
      rows.push({
        id: uuid(),
        board_id: board.id,
        nome,
        posicao: (i + 1) * 1000,
        archived: false,
        cor: null,
        created_at: now,
        updated_at: now,
      }),
    );
    localDb.touch("board_lists");
  });

  // cards_default_start_at
  registerTrigger("before", "cards", (card) => {
    if (!card.start_at) card.start_at = new Date().toISOString();
  });
}
