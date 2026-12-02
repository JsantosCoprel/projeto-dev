import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Pilcrow,
  Underline as UnderlineIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toEditorHtml } from "@/lib/rich-text";
import {
  attachmentLinkHtml,
  fileFromDataUrl,
  fileFromImageUrl,
  isImageFile,
  readClipboardPaste,
} from "@/lib/clipboard-files";
import { openKanbanAttachment } from "@/services/kanbanService";

type Props = {
  /** HTML ou texto legado; convertido para HTML no mount. */
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  /** Envia imagem ou arquivo colado e devolve a URL assinada. */
  onUploadFile?: (file: File) => Promise<{ nome: string; url: string } | null>;
};

function ToolbarButton({
  active,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      title={title}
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

function safeGetHtml(editor: {
  isDestroyed: boolean;
  isEmpty: boolean;
  getHTML: () => string;
}) {
  if (editor.isDestroyed) return "";
  try {
    return editor.isEmpty ? "" : editor.getHTML();
  } catch {
    return "";
  }
}

/**
 * Editor estilo Word para descrição do card: negrito (Ctrl+B), itálico,
 * sublinhado, títulos, parágrafos e listas.
 * StarterKit v3 já inclui underline — não registrar de novo.
 */
export function CardRichTextEditor({
  value,
  onChange,
  placeholder = "Escreva aqui… Cole uma imagem com Ctrl+V.",
  className,
  autoFocus,
  onUploadFile,
}: Props) {
  const [attaching, setAttaching] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const uploadRef = useRef(onUploadFile);
  uploadRef.current = onUploadFile;
  const pasteRef = useRef<(event: ClipboardEvent) => boolean>(() => false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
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
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        class: "card-rich-editor min-h-[7.5rem] px-3 py-2 focus:outline-none",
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
    },
    onUpdate: ({ editor: ed }) => {
      if (ed.isDestroyed) return;
      onChange(safeGetHtml(ed));
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const insertUploaded = async (file: File) => {
    const upload = uploadRef.current;
    const ed = editorRef.current;
    if (!upload || !ed || ed.isDestroyed) return;
    const result = await upload(file);
    if (!result || ed.isDestroyed) return;
    if (isImageFile(file)) {
      ed.chain().focus().setImage({ src: result.url, alt: result.nome }).run();
    } else {
      ed.chain().focus().insertContent(attachmentLinkHtml(result.nome, result.url)).run();
    }
    ed.commands.setTextSelection(ed.state.selection.to);
  };

  pasteRef.current = (event) => {
    const upload = uploadRef.current;
    const plan = readClipboardPaste(event.clipboardData);
    if (!plan || !upload) return false;
    event.preventDefault();
    void (async () => {
      const ed = editorRef.current;
      if (!ed || ed.isDestroyed) return;
      setAttaching(true);
      try {
        if (plan.kind === "files") {
          for (const file of plan.files) await insertUploaded(file);
          return;
        }
        for (const url of plan.urls) {
          const file = fileFromDataUrl(url) || (await fileFromImageUrl(url));
          if (file) {
            await insertUploaded(file);
            continue;
          }
          if (ed.isDestroyed) return;
          ed.chain().focus().setImage({ src: url, alt: "imagem" }).run();
          ed.commands.setTextSelection(ed.state.selection.to);
        }
      } finally {
        setAttaching(false);
      }
    })();
    return true;
  };

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    // Não sobrescreve enquanto o usuário digita (autosave / sync externo).
    if (editor.isFocused) return;
    const next = toEditorHtml(value);
    const current = safeGetHtml(editor);
    if (next !== current) {
      editor.commands.setContent(next || "", { emitUpdate: false });
    }
  }, [value, editor]);

  if (!editor || editor.isDestroyed) return null;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-md border border-border bg-muted/40 focus-within:ring-1 focus-within:ring-ring",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border/70 bg-background/60 px-1 py-1">
        <ToolbarButton
          title="Negrito (Ctrl+B)"
          active={editor.isActive("bold")}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Itálico (Ctrl+I)"
          active={editor.isActive("italic")}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Sublinhado (Ctrl+U)"
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </ToolbarButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <ToolbarButton
          title="Parágrafo"
          active={editor.isActive("paragraph")}
          onClick={() => editor.chain().focus().setParagraph().run()}
        >
          <Pilcrow className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Título 1"
          active={editor.isActive("heading", { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Título 2"
          active={editor.isActive("heading", { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Título 3"
          active={editor.isActive("heading", { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 className="h-3.5 w-3.5" />
        </ToolbarButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <ToolbarButton
          title="Lista com marcadores"
          active={editor.isActive("bulletList")}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Lista numerada"
          active={editor.isActive("orderedList")}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </ToolbarButton>
      </div>
      <EditorContent editor={editor} />
      <p className="flex items-center gap-1.5 border-t border-border/50 px-3 py-1 text-micro text-muted-foreground">
        {attaching ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
        {attaching
          ? "Enviando…"
          : "Ctrl+V cola imagem ou arquivo · Ctrl+B negrito · Ctrl+I itálico · Ctrl+U sublinhado"}
      </p>
    </div>
  );
}
