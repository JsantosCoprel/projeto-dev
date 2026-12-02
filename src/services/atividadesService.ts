/** Mural: log de tudo que acontece nos módulos, para todo mundo ficar sabendo. */
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserId } from "@/data/session";

export type Modulo = "ideias" | "projetos" | "kanban" | "conteudo" | "config";
export type Atividade = {
  id: string;
  tipo: string;
  modulo: Modulo;
  titulo: string;
  descricao: string | null;
  link: string | null;
  ref_id: string | null;
  autor_id: string | null;
  created_at: string;
  autor?: { id: string; nome: string } | null;
};

export async function registrarAtividade(a: {
  tipo: string;
  modulo: Modulo;
  titulo: string;
  descricao?: string | null;
  link?: string | null;
  ref_id?: string | null;
}) {
  await supabase.from("atividades").insert({ ...a, autor_id: getCurrentUserId() });
}

export async function listarAtividades(opts?: { limit?: number; modulo?: Modulo | null }): Promise<Atividade[]> {
  let q = supabase
    .from("atividades")
    .select("*, autor:profiles(id, nome)")
    .order("created_at", { ascending: false })
    .limit(opts?.limit ?? 50);
  if (opts?.modulo) q = q.eq("modulo", opts.modulo);
  const { data, error } = await q;
  if (error) throw error;
  return data as Atividade[];
}

// ---------------------------------------------------------------- notificações (sino)
export type Notificacao = {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: string;
  card_id: string | null;
  board_id: string | null;
  link: string | null;
  preview: string;
  created_at: string;
  read_at: string | null;
  actor?: { nome: string } | null;
  card?: { titulo: string } | null;
};

export async function notificar(n: { recipientIds: string[]; type: string; preview: string; link: string }) {
  const actor = getCurrentUserId();
  const rows = [...new Set(n.recipientIds)]
    .filter((id) => id && id !== actor)
    .map((recipient_id) => ({
      recipient_id,
      actor_id: actor,
      type: n.type,
      preview: n.preview,
      link: n.link,
      card_id: null,
      board_id: null,
    }));
  if (rows.length) await supabase.from("notifications").insert(rows);
}

export async function listarNotificacoes(userId: string): Promise<Notificacao[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*, actor:profiles!actor_id(nome), card:cards(titulo)")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) throw error;
  return data as Notificacao[];
}

export async function marcarNotificacoesLidas(userId: string) {
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", userId)
    .is("read_at", null);
}
