import type { ReactNode } from "react";
import type { TeamMemberOption } from "@/lib/kanban-card";

/**
 * Menções são guardadas como `@[Nome](uuid-do-perfil)` dentro do texto —
 * assim, mesmo que a pessoa mude de nome depois, a menção continua
 * apontando para o perfil certo.
 *
 * Na UI de edição o usuário só vê `@Nome` (sem o UUID), para evitar
 * editar/quebrar o código por acidente. Na gravação, reconvertemos
 * para o token estável via `mentionsForStorage`.
 */
const MENTION_TOKEN_RE = /@\[([^\]]+)\]\(([0-9a-fA-F-]{36})\)/g;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Ids únicos de perfis mencionados em um texto (comentário ou descrição). */
export function extractMentionIds(text: string | null | undefined): string[] {
  if (!text) return [];
  const ids = new Set<string>();
  for (const match of text.matchAll(MENTION_TOKEN_RE)) {
    ids.add(match[2]);
  }
  return [...ids];
}

/** Monta o token estável a persistir no banco. */
export function mentionToken(person: Pick<TeamMemberOption, "profile_id" | "nome" | "email">) {
  const label = (person.nome || person.email || "Usuário").trim();
  return `@[${label}](${person.profile_id})`;
}

/** Forma amigável mostrada no textarea ao escolher alguém no dropdown. */
export function mentionAtLabel(person: Pick<TeamMemberOption, "nome" | "email">) {
  const label = (person.nome || person.email || "Usuário").trim();
  return `@${label}`;
}

/**
 * Converte tokens de armazenamento `@[Nome](uuid)` para a forma editável
 * `@Nome`, sem expor o id do perfil.
 */
export function mentionsToDisplay(text: string): string {
  return text.replace(MENTION_TOKEN_RE, "@$1");
}

/**
 * Converte `@Nome` (e tokens já estáveis) de volta para `@[Nome](uuid)`
 * usando a lista de pessoas do quadro. Nomes mais longos têm prioridade
 * para não “engolir” menções parciais.
 */
export function mentionsForStorage(
  text: string,
  people: Pick<TeamMemberOption, "profile_id" | "nome" | "email">[],
): string {
  const protectedTokens: string[] = [];
  let working = text.replace(MENTION_TOKEN_RE, (token) => {
    const idx = protectedTokens.length;
    protectedTokens.push(token);
    return `\u0000${idx}\u0000`;
  });

  const candidates = people
    .map((person) => ({
      person,
      label: (person.nome || person.email || "").trim(),
    }))
    .filter((c) => c.label.length > 0)
    .sort((a, b) => b.label.length - a.label.length);

  for (const { person, label } of candidates) {
    const re = new RegExp(`@${escapeRegExp(label)}(?![\\w])`, "g");
    working = working.replace(re, mentionToken(person));
  }

  return working.replace(/\u0000(\d+)\u0000/g, (_, idx) => protectedTokens[Number(idx)] ?? "");
}

type MentionNode =
  | { type: "text"; key: string; value: string }
  | { type: "mention"; key: string; label: string; id: string };

/** Quebra o texto em pedaços simples de texto + menções, para renderização. */
export function splitMentionNodes(text: string): MentionNode[] {
  const nodes: MentionNode[] = [];
  let lastIndex = 0;
  let i = 0;
  for (const match of text.matchAll(MENTION_TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push({ type: "text", key: `t${i++}`, value: text.slice(lastIndex, start) });
    }
    nodes.push({ type: "mention", key: `m${i++}`, label: match[1], id: match[2] });
    lastIndex = start + match[0].length;
  }
  if (lastIndex < text.length) {
    nodes.push({ type: "text", key: `t${i++}`, value: text.slice(lastIndex) });
  }
  return nodes;
}

/**
 * Renderiza texto livre com tokens de menção como "chips" destacados.
 * Use em conteúdo só-leitura (comentários já postados).
 */
export function renderTextWithMentions(
  text: string,
  renderMention: (label: string, id: string, key: string) => ReactNode,
): ReactNode[] {
  return splitMentionNodes(text).map((node) =>
    node.type === "mention" ? renderMention(node.label, node.id, node.key) : node.value,
  );
}

/**
 * Enquanto o usuário digita, procura um "@gatilho" ativo terminando no
 * cursor (ex.: "oi @mar" com o cursor logo depois de "mar") para abrir o
 * dropdown de menção. Retorna null se o cursor não estiver "dentro" de uma
 * menção sendo digitada.
 */
export function findActiveMentionTrigger(
  text: string,
  cursor: number,
): { start: number; query: string } | null {
  const before = text.slice(0, cursor);
  const match = /(?:^|\s)@([^\s@]{0,40})$/.exec(before);
  if (!match) return null;
  const query = match[1] ?? "";
  const start = before.length - query.length - 1; // posição do "@"
  return { start, query };
}

/** Substitui o "@query" em digitação pela forma amigável `@Nome`. */
export function applyMentionSelection(
  text: string,
  trigger: { start: number; query: string },
  cursor: number,
  person: Pick<TeamMemberOption, "profile_id" | "nome" | "email">,
): { text: string; cursor: number } {
  const token = mentionAtLabel(person) + " ";
  const next = text.slice(0, trigger.start) + token + text.slice(cursor);
  return { text: next, cursor: trigger.start + token.length };
}
