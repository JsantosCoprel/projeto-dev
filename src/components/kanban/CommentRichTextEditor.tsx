import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Paperclip,
  Strikethrough,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { initials, type TeamMemberOption } from "@/lib/kanban-card";
import { findActiveMentionTrigger, mentionAtLabel } from "@/lib/mentions";
import { htmlHasContent, toEditorHtml } from "@/lib/rich-text";
import {
  attachmentLinkHtml,
  fileFromDataUrl,
  fileFromImageUrl,
  isImageFile,
  readClipboardPaste,
} from "@/lib/clipboard-files";
import { openKanbanAttachment } from "@/services/kanbanService";

type Props = {
  value: string;
  onChange: (html: string) => void;
  people: TeamMemberOption[];
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Envia anexo e devolve URL para inserir link no comentário. */
  onAttach?: (file: File) => Promise<{ nome: string; url: string } | null>;
};

function ToolbarButton({
  active,
  onClick,
  title,
  disabled,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      title={title}
      disabled={disabled}
      className={cn(
        "h-7 w-7 shrink-0 text-muted-foreground",
        active && "bg-muted text-foreground",
      )}
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      {children}
    </Button>
  );
}

function matchPerson(p: TeamMemberOption, q: string) {
  if (!q) return true;
  const raw = q.toLowerCase();
  const nome = (p.nome || "").toLowerCase();
  const email = (p.email || "").toLowerCase();
  return nome.includes(raw) || email.includes(raw) || email.split("@")[0]?.includes(raw);
}

function syncMentionFromEditor(ed: Editor) {
  const { from } = ed.state.selection;
  const textBefore = ed.state.doc.textBetween(0, from, "\n", "\n");
  return findActiveMentionTrigger(textBefore, textBefore.length);
}

/**
 * Editor de comentários estilo Trello: negrito, itálico, listas, link,
 * anexo e menções @ com dropdown funcional.
 */
export function CommentRichTextEditor({
  value,
  onChange,
  people,
  placeholder = "Escreva um comentário… (@ para mencionar, Ctrl+V cola imagem)",
  className,
  autoFocus,
  disabled,
  onAttach,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [trigger, setTrigger] = useState<{ start: number; query: string } | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [attaching, setAttaching] = useState(false);
  const triggerRef = useRef(trigger);
  const highlightRef = useRef(highlight);
  const matchesRef = useRef<TeamMemberOption[]>([]);

  triggerRef.current = trigger;
  highlightRef.current = highlight;

  const editorRef = useRef<Editor | null>(null);
  const pickMentionRef = useRef<(person: TeamMemberOption) => void>(() => {});
  const pasteRef = useRef<(event: ClipboardEvent) => boolean>(() => false);

  pickMentionRef.current = (person: TeamMemberOption) => {
    const ed = editorRef.current;
    if (!ed || !triggerRef.current) return;
    const t = triggerRef.current;
    const { from } = ed.state.selection;
    const deleteFrom = from - t.query.length - 1;
    ed.chain()
      .focus()
      .deleteRange({ from: Math.max(0, deleteFrom), to: from })
      .insertContent(mentionAtLabel(person) + " ")
      .run();
    setTrigger(null);
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: {
            rel: "noopener noreferrer",
            target: "_blank",
          },
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
        HTMLAttributes: {
          class: "max-w-full h-auto rounded-md my-2",
          title: "Clique para abrir",
        },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: toEditorHtml(value),
    editable: !disabled,
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        class: "card-rich-editor comment-rich-editor min-h-[4.5rem] px-3 py-2 focus:outline-none",
      },
      handlePaste: (_view, event) => pasteRef.current(event),
      handleClick: (_view, _pos, event) => {
        const img = (event.target as HTMLElement | null)?.closest?.("img");
        if (!img) return false;
        const src = img.getAttribute("src");
        if (!src) return false;
        openKanbanAttachment({ href: src });
        return false;
      },
      handleKeyDown: (_view, event) => {
        const t = triggerRef.current;
        const list = matchesRef.current;
        if (!t || list.length === 0) return false;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setHighlight((h) => (h + 1) % list.length);
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          setHighlight((h) => (h - 1 + list.length) % list.length);
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          const person = list[highlightRef.current];
          if (person) pickMentionRef.current(person);
          return true;
        }
        if (event.key === "Escape") {
          setTrigger(null);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (ed.isDestroyed) return;
      try {
        onChange(ed.isEmpty ? "" : ed.getHTML());
      } catch {
        onChange("");
      }
      setTrigger(syncMentionFromEditor(ed));
      setHighlight(0);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (ed.isDestroyed) return;
      setTrigger(syncMentionFromEditor(ed));
      setHighlight(0);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    try {
      const next = toEditorHtml(value);
      const current = editor.isEmpty ? "" : editor.getHTML();
      if (next !== current) {
        editor.commands.setContent(next || "", { emitUpdate: false });
      }
    } catch {
      /* editor schema not ready */
    }
  }, [value, editor]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  const matches = useMemo(() => {
    if (!trigger) return [];
    return people.filter((p) => matchPerson(p, trigger.query)).slice(0, 8);
  }, [trigger, people]);

  matchesRef.current = matches;

  const setLink = () => {
    if (!editor) return;
    const prev = (editor.getAttributes("link").href as string) || "";
    const url = window.prompt("URL do link:", prev || "https://");
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
  };

  const handleAttach = async (file: File) => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed || !onAttach) return;
    setAttaching(true);
    try {
      const result = await onAttach(file);
      if (!result || ed.isDestroyed) return;
      if (isImageFile(file)) {
        ed.chain().focus().setImage({ src: result.url, alt: result.nome }).run();
      } else {
        ed.chain().focus().insertContent(attachmentLinkHtml(result.nome, result.url)).run();
      }
      ed.commands.setTextSelection(ed.state.selection.to);
    } finally {
      setAttaching(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  pasteRef.current = (event) => {
    const plan = readClipboardPaste(event.clipboardData);
    if (!plan || !onAttach || disabled) return false;
    event.preventDefault();
    void (async () => {
      if (plan.kind === "files") {
        for (const file of plan.files) await handleAttach(file);
        return;
      }
      for (const url of plan.urls) {
        const file = fileFromDataUrl(url) || (await fileFromImageUrl(url));
        if (file) {
          await handleAttach(file);
          continue;
        }
        const ed = editorRef.current;
        if (!ed || ed.isDestroyed) return;
        ed.chain().focus().setImage({ src: url, alt: "imagem" }).run();
        ed.commands.setTextSelection(ed.state.selection.to);
      }
    })();
    return true;
  };

  if (!editor) return null;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-md border border-border bg-background focus-within:ring-1 focus-within:ring-ring",
        disabled && "pointer-events-none opacity-60",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border/70 bg-muted/30 px-1 py-1">
        <ToolbarButton
          title="Negrito (Ctrl+B)"
          active={editor.isActive("bold")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Itálico (Ctrl+I)"
          active={editor.isActive("italic")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Tachado"
          active={editor.isActive("strike")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </ToolbarButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <ToolbarButton
          title="Lista com marcadores"
          active={editor.isActive("bulletList")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Lista numerada"
          active={editor.isActive("orderedList")}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </ToolbarButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <ToolbarButton
          title="Inserir link"
          active={editor.isActive("link")}
          disabled={disabled}
          onClick={setLink}
        >
          <Link2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        {onAttach ? (
          <ToolbarButton
            title="Anexar arquivo"
            disabled={disabled || attaching}
            onClick={() => fileRef.current?.click()}
          >
            {attaching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Paperclip className="h-3.5 w-3.5" />
            )}
          </ToolbarButton>
        ) : null}
      </div>

      <EditorContent editor={editor} />

      {onAttach ? (
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleAttach(file);
          }}
        />
      ) : null}

      {trigger && matches.length > 0 && (
        <div className="absolute left-2 right-2 top-[2.75rem] z-50 max-h-56 overflow-y-auto rounded-md border border-border bg-popover shadow-md">
          <ul className="p-1">
            {matches.map((p, idx) => (
              <li key={p.profile_id}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickMentionRef.current(p);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
                    idx === highlight ? "bg-muted" : "hover:bg-muted/70",
                  )}
                >
                  <Avatar className="h-6 w-6">
                    <AvatarImage src={p.avatar_url || undefined} />
                    <AvatarFallback className="text-[9px]">
                      {initials(p.nome, p.email)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate">{p.nome || p.email}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export { htmlHasContent };
