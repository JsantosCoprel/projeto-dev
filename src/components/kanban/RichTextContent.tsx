import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { htmlToPlainPreview, looksLikeHtml, sanitizeRichHtml } from "@/lib/rich-text";
import { renderTextWithMentions } from "@/lib/mentions";
import { cn } from "@/lib/utils";
import {
  extractKanbanAnexoPath,
  openKanbanAttachment,
  resignKanbanImagesInHtml,
} from "@/services/kanbanService";

type Props = {
  value: string;
  className?: string;
  /** Preview curto no face do card (sem HTML). */
  plainClamp?: boolean;
};

const mentionClass =
  "mention-chip inline-flex items-center rounded bg-primary/10 px-1 font-medium text-primary";

/**
 * Clique em link de anexo do quadro: re-assina (JWT de 1h no HTML expira).
 * Links normais seguem o browser.
 */
function handleRichTextClick(e: MouseEvent<HTMLElement>) {
  const el = e.target as HTMLElement | null;
  const img = el?.closest?.("img");
  const a = el?.closest?.("a");
  if (img) {
    const src = img.getAttribute("src");
    if (!src) return;
    e.preventDefault();
    e.stopPropagation();
    openKanbanAttachment({ href: a?.getAttribute("href") || src });
    return;
  }
  if (!a) return;
  const href = a.getAttribute("href");
  if (!extractKanbanAnexoPath(href)) return;
  e.preventDefault();
  e.stopPropagation();
  openKanbanAttachment({ href });
}

/**
 * Leitura da descrição rica: HTML sanitizado + chips de menção.
 * Texto legado (sem tags) continua com o renderer de menções antigo.
 */
export function RichTextContent({ value, className, plainClamp }: Props) {
  const html = useMemo(() => {
    if (!value.trim()) return "";
    if (!looksLikeHtml(value)) return null;
    return sanitizeRichHtml(value, { mentionClass });
  }, [value]);

  const [freshHtml, setFreshHtml] = useState<string | null>(null);
  useEffect(() => {
    if (!html || !html.includes("<img")) {
      setFreshHtml(null);
      return;
    }
    let cancel = false;
    setFreshHtml(null);
    void resignKanbanImagesInHtml(html).then((next) => {
      if (!cancel) setFreshHtml(next === html ? null : next);
    });
    return () => {
      cancel = true;
    };
  }, [html]);
  const renderedHtml = freshHtml ?? html;

  if (!value.trim()) return null;

  if (plainClamp) {
    const plain = htmlToPlainPreview(value).replace(
      /@\[([^\]]+)\]\(([0-9a-fA-F-]{36})\)/g,
      "@$1",
    );
    return (
      <p className={cn("text-xs text-muted-foreground line-clamp-2", className)}>{plain}</p>
    );
  }

  if (html == null) {
    // Legado: linkifica URLs soltas via sanitize (como HTML de parágrafo).
    const asHtml = sanitizeRichHtml(
      value
        .split(/\n/)
        .map((line) => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") || "<br>"}</p>`)
        .join(""),
      { mentionClass },
    );
    if (/https?:\/\//i.test(value) || /@\[/.test(value)) {
      return (
        <div
          className={cn("rich-text-content break-words text-sm text-foreground", className)}
          dangerouslySetInnerHTML={{ __html: asHtml }}
          onClick={handleRichTextClick}
        />
      );
    }
    return (
      <p className={cn("whitespace-pre-wrap break-words text-sm text-foreground", className)}>
        {renderTextWithMentions(value, (label, _id, key) => (
          <span
            key={key}
            className="inline-flex items-center rounded bg-primary/10 px-1 font-medium text-primary"
          >
            @{label}
          </span>
        ))}
      </p>
    );
  }

  return (
    <div
      className={cn("rich-text-content break-words text-sm text-foreground", className)}
      dangerouslySetInnerHTML={{ __html: renderedHtml || "" }}
      onClick={handleRichTextClick}
    />
  );
}
