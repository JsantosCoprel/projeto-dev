/** Colar arquivos/imagens nos editores rich text. */
export type ClipboardPastePlan = { kind: "files"; files: File[] } | { kind: "urls"; urls: string[] };

export function isImageFile(file: File | Blob): boolean {
  return (file.type || "").startsWith("image/");
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function attachmentLinkHtml(nome: string, url: string): string {
  return `<p><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">📎 ${escapeHtml(nome)}</a></p>`;
}

/** Decide o que fazer com o conteúdo colado; null = deixa o editor colar texto normal. */
export function readClipboardPaste(data: DataTransfer | null): ClipboardPastePlan | null {
  if (!data) return null;
  const files = Array.from(data.files || []);
  if (files.length) return { kind: "files", files };
  const html = data.getData("text/html");
  if (html) {
    const urls = Array.from(html.matchAll(/<img[^>]+src="([^"]+)"/gi)).map((m) => m[1]);
    const text = data.getData("text/plain");
    // Só intercepta quando é imagem pura (print colado), não texto com imagem.
    if (urls.length && !text.trim()) return { kind: "urls", urls };
  }
  return null;
}

export function fileFromDataUrl(url: string, nome = "imagem-colada"): File | null {
  const m = url.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) return null;
  const bin = atob(m[2]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const ext = m[1].split("/")[1] || "png";
  return new File([arr], `${nome}.${ext}`, { type: m[1] });
}

export async function fileFromImageUrl(url: string, nome = "imagem"): Promise<File | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!isImageFile(blob)) return null;
    const ext = blob.type.split("/")[1] || "png";
    return new File([blob], `${nome}.${ext}`, { type: blob.type });
  } catch {
    return null;
  }
}
