/**
 * Notificações do kanban (sino do topo). Grava na tabela `notifications`
 * com o mesmo formato do SQL `kanban-notificacoes.sql`.
 */
import { supabase } from "@/integrations/supabase/client";
import { extractMentionIds } from "@/lib/mentions";
import { htmlToPlainPreview } from "@/lib/rich-text";

export type NotificationType =
  | "mention_description"
  | "mention_comment"
  | "comment_reply"
  | "card_member_added"
  | "card_shared"
  | "checklist_assigned"
  | "checklist_ready"
  | "ideia_aprovacao"
  | "ideia_decisao"
  | "projeto";

type Base = { actorId: string | null | undefined; cardId: string; boardId: string };

async function inserir(rows: Record<string, unknown>[]) {
  if (!rows.length) return true;
  const { error } = await supabase.from("notifications").insert(rows);
  if (error) console.warn("notificação:", error.message);
  return !error;
}

const preview = (s: string | null | undefined) => htmlToPlainPreview(s || "").slice(0, 160);

export async function notifyMentions(
  opts: Base & { text: string; previousText?: string | null; type: NotificationType; commentId?: string },
) {
  if (!opts.actorId) return;
  const antes = new Set(extractMentionIds(opts.previousText || ""));
  const novos = extractMentionIds(opts.text).filter((id) => !antes.has(id) && id !== opts.actorId);
  await inserir(
    [...new Set(novos)].map((recipient_id) => ({
      recipient_id,
      actor_id: opts.actorId,
      type: opts.type,
      card_id: opts.cardId,
      board_id: opts.boardId,
      comment_id: opts.commentId ?? null,
      preview: preview(opts.text),
    })),
  );
}

function single(type: NotificationType) {
  return async (
    opts: Base & {
      recipientId: string | null | undefined;
      cardTitulo?: string;
      itemTitulo?: string;
      commentId?: string;
      preview?: string;
    },
  ) => {
    if (!opts.actorId || !opts.recipientId || opts.recipientId === opts.actorId) return true;
    return inserir([
      {
        recipient_id: opts.recipientId,
        actor_id: opts.actorId,
        type,
        card_id: opts.cardId,
        board_id: opts.boardId,
        comment_id: opts.commentId ?? null,
        preview: preview(opts.preview ?? opts.itemTitulo ?? opts.cardTitulo ?? ""),
      },
    ]);
  };
}

export const notifyCommentReply = single("comment_reply");
export const notifyCardMemberAdded = single("card_member_added");
export const notifyCardShared = single("card_shared");
export const notifyChecklistAssigned = single("checklist_assigned");
export const notifyChecklistReady = single("checklist_ready");
