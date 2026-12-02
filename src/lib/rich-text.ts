/**
 * Helpers para descrição rica dos cards do quadro (HTML via TipTap).
 * Menções `@[Nome](uuid)` continuam no texto; o HTML só envolve o conteúdo.
 */

const HTML_TAG_RE = /<\/?[a-z][\s\S]*?>/i;

/** Conteúdo já é HTML do editor (vs texto legado com quebras de linha). */
export function looksLikeHtml(value: string | null | undefined): boolean {
  return Boolean(value && HTML_TAG_RE.test(value));
}

/** Texto legado → HTML de parágrafos para o TipTap. */
export function plainTextToHtml(text: string): string {
  const trimmed = text.replace(/\r\n/g, "\n").trim();
  if (!trimmed) return "";
  return trimmed
    .split(/\n{2,}/)
    .map((block) => {
      const withBreaks = block
        .split("\n")
        .map((line) => escapeHtml(line))
        .join("<br>");
      return `<p>${withBreaks || "<br>"}</p>`;
    })
    .join("");
}

/** Garante HTML editável: legado vira parágrafos; HTML passa direto. */
export function toEditorHtml(value: string | null | undefined): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  if (looksLikeHtml(raw)) return raw;
  return plainTextToHtml(raw);
}

/** True se o HTML tiver texto, imagem ou link (comentário só com a foto conta). */
export function htmlHasContent(html: string | null | undefined): boolean {
  if (!html) return false;
  if (/<img\b[^>]*\bsrc\s*=/i.test(html)) return true;
  if (/<a\b[^>]*\bhref\s*=/i.test(html)) return true;
  return htmlToPlainPreview(html).trim().length > 0;
}

/** Remove tags para preview no face do card / busca. */
export function htmlToPlainPreview(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "h1",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "a",
  "span",
  "div",
  "label",
  "input",
  "img",
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "target", "rel", "class"]),
  span: new Set(["class", "data-mention-id", "style"]),
  p: new Set(["class", "style"]),
  h1: new Set(["class", "style"]),
  h2: new Set(["class", "style"]),
  h3: new Set(["class", "style"]),
  ul: new Set(["class", "data-type"]),
  ol: new Set(["class"]),
  li: new Set(["class", "data-type", "data-checked"]),
  div: new Set(["class"]),
  label: new Set(["class"]),
  input: new Set(["type", "checked", "disabled"]),
  img: new Set(["src", "alt", "title", "class", "width", "height"]),
};

/** Aceita https ou URL pública do storage Supabase. */
function isSafeImageSrc(src: string): boolean {
  const s = src.trim();
  if (!s) return false;
  if (/^https:\/\//i.test(s)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(s)) return true;
  return false;
}

/** Transforma URLs soltas (fora de <a>) em links clicáveis. */
function linkifyTextNodes(root: ParentNode) {
  const urlRe = /https?:\/\/[^\s<>"'`)\]]+/gi;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) textNodes.push(n as Text);

  for (const textNode of textNodes) {
    if (textNode.parentElement?.closest("a")) continue;
    const raw = textNode.nodeValue || "";
    if (!/https?:\/\//i.test(raw)) continue;
    urlRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    let last = 0;
    const frag = document.createDocumentFragment();
    let found = false;
    while ((match = urlRe.exec(raw))) {
      found = true;
      const url = match[0].replace(/[.,;:!?)]+$/g, "");
      const trailing = match[0].slice(url.length);
      if (match.index > last) {
        frag.appendChild(document.createTextNode(raw.slice(last, match.index)));
      }
      if (/^https?:\/\//i.test(url)) {
        const a = document.createElement("a");
        a.href = url;
        a.textContent = url;
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer");
        frag.appendChild(a);
      } else {
        frag.appendChild(document.createTextNode(match[0]));
      }
      if (trailing) frag.appendChild(document.createTextNode(trailing));
      last = match.index + match[0].length;
    }
    if (!found) continue;
    if (last < raw.length) frag.appendChild(document.createTextNode(raw.slice(last)));
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

/**
 * Sanitiza HTML do TipTap para exibição (allowlist simples, sem deps).
 * Menções `@[Nome](id)` viram chips `<span class="mention-chip">`.
 * URLs soltas viram `<a target="_blank">`.
 */
export function sanitizeRichHtml(
  html: string,
  opts?: { mentionClass?: string },
): string {
  if (typeof document === "undefined") return html;
  const mentionClass = opts?.mentionClass || "mention-chip";
  const withMentions = html.replace(
    /@\[([^\]]+)\]\(([0-9a-fA-F-]{36})\)/g,
    (_m, label: string, id: string) =>
      `<span class="${mentionClass}" data-mention-id="${id}">@${escapeHtml(label)}</span>`,
  );

  const template = document.createElement("template");
  template.innerHTML = withMentions;
  const walk = (node: Node) => {
    const children = [...node.childNodes];
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (!ALLOWED_TAGS.has(tag)) {
          const text = document.createTextNode(el.textContent || "");
          el.replaceWith(text);
          continue;
        }
        [...el.attributes].forEach((attr) => {
          const name = attr.name.toLowerCase();
          const allowed = ALLOWED_ATTRS[tag];
          if (!allowed || !allowed.has(name)) {
            el.removeAttribute(attr.name);
            return;
          }
          if (name === "style") {
            const color = el.style.color?.trim();
            el.removeAttribute("style");
            if (color && /^#[0-9a-fA-F]{3,8}$|^rgb\(|^rgba\(|^hsl\(/.test(color)) {
              el.style.color = color;
            }
          }
          if (tag === "input" && name === "type" && attr.value !== "checkbox") {
            el.removeAttribute(attr.name);
          }
        });
        if (tag === "input" && el.getAttribute("type") === "checkbox") {
          el.setAttribute("disabled", "disabled");
        }
        if (tag === "a") {
          const href = el.getAttribute("href") || "";
          if (!/^(https?:|mailto:)/i.test(href)) el.removeAttribute("href");
          el.setAttribute("rel", "noopener noreferrer");
          el.setAttribute("target", "_blank");
        }
        if (tag === "img") {
          const src = el.getAttribute("src") || "";
          if (!isSafeImageSrc(src)) {
            el.remove();
            continue;
          }
          el.setAttribute("loading", "lazy");
          el.setAttribute("decoding", "async");
          if (!el.getAttribute("alt")) el.setAttribute("alt", "");
          const cls = el.getAttribute("class") || "";
          if (!/\bmax-w-full\b/.test(cls)) {
            el.setAttribute("class", `${cls} max-w-full h-auto rounded-md`.trim());
          }
        }
        walk(el);
      }
    }
  };
  walk(template.content);
  linkifyTextNodes(template.content);
  // TipTap serializa linhas em branco como <p></p>; sem <br> a altura colapsa na leitura.
  template.content.querySelectorAll("p").forEach((p) => {
    if (p.childNodes.length === 0 || (p.textContent === "" && !p.querySelector("img, br"))) {
      p.appendChild(document.createElement("br"));
    }
  });
  return template.innerHTML;
}
