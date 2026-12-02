/**
 * Tipos das tabelas (escritos à mão a partir do SQL do kanban-core + módulos do Portal DEV).
 * Com Supabase real, substituir pelo arquivo gerado por `supabase gen types`.
 */
type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          nome: string;
          email: string | null;
          avatar_url: string | null;
          papel: "dev" | "coordenador" | "admin";
          cargo: string | null;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
      };
      teams: {
        Row: {
          id: string;
          nome: string;
          slug: string;
          descricao: string | null;
          cor: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      team_members: {
        Row: { id: string; team_id: string; profile_id: string; role: "admin" | "member"; created_at: string };
      };
      boards: {
        Row: {
          id: string;
          team_id: string;
          nome: string;
          descricao: string | null;
          background: string | null;
          created_by: string | null;
          archived: boolean;
          created_at: string;
          updated_at: string;
        };
      };
      board_lists: {
        Row: {
          id: string;
          board_id: string;
          nome: string;
          posicao: number;
          archived: boolean;
          cor: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      cards: {
        Row: {
          id: string;
          board_id: string;
          list_id: string;
          titulo: string;
          descricao: string | null;
          posicao: number;
          due_at: string | null;
          start_at: string | null;
          cover_url: string | null;
          archived: boolean;
          completed_at: string | null;
          created_by: string | null;
          empresa_id: string | null;
          feira_id: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      card_members: { Row: { id: string; card_id: string; profile_id: string; created_at: string } };
      board_labels: {
        Row: { id: string; board_id: string; nome: string; cor: string; emoji: string | null; created_at: string };
      };
      card_labels: { Row: { card_id: string; label_id: string; created_at: string } };
      card_checklists: {
        Row: { id: string; card_id: string; titulo: string; posicao: number; created_at: string; updated_at: string };
      };
      card_checklist_items: {
        Row: {
          id: string;
          checklist_id: string;
          titulo: string;
          concluido: boolean;
          posicao: number;
          assignee_id: string | null;
          started_at: string | null;
          completed_at: string | null;
          due_at: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      card_comments: {
        Row: {
          id: string;
          card_id: string;
          author_id: string;
          parent_id: string | null;
          corpo: string;
          created_at: string;
          updated_at: string;
        };
      };
      card_attachments: {
        Row: {
          id: string;
          card_id: string;
          nome: string;
          url: string;
          storage_path: string | null;
          mime_type: string | null;
          tamanho: number | null;
          uploaded_by: string | null;
          created_at: string;
        };
      };
      board_view_prefs: {
        Row: { board_id: string; profile_id: string; personal_lists: Json; placements: Json; updated_at: string };
      };
      empresas: { Row: { id: string; nome: string; logo_url: string | null; created_at: string } };
      card_empresas: { Row: { card_id: string; empresa_id: string; created_at: string } };
    };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> = Partial<Tables<T>>;
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> = Partial<Tables<T>>;
