/**
 * Conteúdo / cursos: trilhas → aulas (gravações de encontros, processos, padrões).
 * Vídeo por link (YouTube, Stream/SharePoint, Drive, Loom, Vimeo, mp4) + materiais pequenos.
 */
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserId } from "@/data/session";
import { midPosition } from "@/lib/kanban";
import { registrarAtividade } from "@/services/atividadesService";

export const CONTEUDO_BUCKET = "conteudo";
export const LIMITE_MATERIAL_MB = 10;

export type Trilha = {
  id: string;
  titulo: string;
  descricao: string;
  cor: string;
  icone: string;
  posicao: number;
  created_by: string | null;
  created_at: string;
  aulas?: { id: string }[];
};

export type Aula = {
  id: string;
  trilha_id: string;
  titulo: string;
  descricao: string;
  video_url: string | null;
  data_encontro: string | null;
  palestrantes: string[];
  duracao_min: number | null;
  tags: string[];
  posicao: number;
  projeto_id: string | null;
  created_by: string | null;
  created_at: string;
  trilha?: { id: string; titulo: string; cor: string; icone: string } | null;
  materiais?: Material[];
  projeto?: { id: string; titulo: string } | null;
};

export type Material = {
  id: string;
  aula_id: string;
  nome: string;
  storage_path: string | null;
  url: string | null;
  mime_type: string | null;
  tamanho: number | null;
  created_at: string;
};

export type ComentarioAula = {
  id: string;
  aula_id: string;
  autor_id: string | null;
  corpo: string;
  created_at: string;
  autor?: { id: string; nome: string } | null;
};

// ---------------------------------------------------------------- trilhas
export async function listarTrilhas(): Promise<Trilha[]> {
  const { data, error } = await supabase.from("trilhas").select("*, aulas(id)").order("posicao");
  if (error) throw error;
  return data as Trilha[];
}

export async function salvarTrilha(t: Partial<Trilha> & { titulo: string }) {
  const { aulas, ...clean } = t as any;
  if (t.id) {
    const { error } = await supabase.from("trilhas").update(clean).eq("id", t.id);
    if (error) throw error;
    return;
  }
  const trilhas = await listarTrilhas();
  const { error } = await supabase
    .from("trilhas")
    .insert({ ...clean, posicao: midPosition(trilhas.at(-1)?.posicao ?? null, null), created_by: getCurrentUserId() });
  if (error) throw error;
}

export async function excluirTrilha(id: string) {
  const { data: aulas } = await supabase.from("aulas").select("id").eq("trilha_id", id);
  for (const a of aulas ?? []) await removerArquivosDaAula(a.id);
  const { error } = await supabase.from("trilhas").delete().eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------------- aulas
const SELECT_AULA =
  "*, trilha:trilhas(id, titulo, cor, icone), materiais:aula_materiais(*), projeto:projetos(id, titulo)";

export async function listarAulas(): Promise<Aula[]> {
  const { data, error } = await supabase
    .from("aulas")
    .select(SELECT_AULA)
    .order("posicao");
  if (error) throw error;
  return data as Aula[];
}

export async function buscarAula(id: string): Promise<Aula | null> {
  const { data, error } = await supabase.from("aulas").select(SELECT_AULA).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Aula | null;
}

export type AulaInput = Pick<
  Aula,
  "trilha_id" | "titulo" | "descricao" | "video_url" | "data_encontro" | "palestrantes" | "duracao_min" | "tags" | "projeto_id"
>;

export async function salvarAula(id: string | null, input: AulaInput): Promise<string> {
  if (id) {
    const { error } = await supabase.from("aulas").update(input).eq("id", id);
    if (error) throw error;
    return id;
  }
  const { data: ult } = await supabase
    .from("aulas")
    .select("posicao")
    .eq("trilha_id", input.trilha_id)
    .order("posicao", { ascending: false })
    .limit(1);
  const { data, error } = await supabase
    .from("aulas")
    .insert({ ...input, posicao: midPosition(ult?.[0]?.posicao ?? null, null), created_by: getCurrentUserId() })
    .select("id")
    .single();
  if (error) throw error;
  await registrarAtividade({
    tipo: "aula_publicada",
    modulo: "conteudo",
    titulo: `Novo conteúdo: ${input.titulo}`,
    link: `/conteudo/aula/${data.id}`,
    ref_id: data.id,
  });
  return data.id;
}

async function removerArquivosDaAula(aulaId: string) {
  const { data } = await supabase.from("aula_materiais").select("storage_path").eq("aula_id", aulaId);
  const paths = (data ?? []).map((m: any) => m.storage_path).filter(Boolean);
  if (paths.length) await supabase.storage.from(CONTEUDO_BUCKET).remove(paths);
}

export async function excluirAula(id: string) {
  await removerArquivosDaAula(id);
  const { error } = await supabase.from("aulas").delete().eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------------- materiais
export async function anexarMaterial(aulaId: string, file: File) {
  if (file.size > LIMITE_MATERIAL_MB * 1024 * 1024)
    throw new Error(`Arquivo maior que ${LIMITE_MATERIAL_MB} MB. Para vídeos e arquivos grandes, use um link (Teams/SharePoint/Drive).`);
  const path = `${aulaId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
  const up = await supabase.storage.from(CONTEUDO_BUCKET).upload(path, file);
  if (up.error) throw new Error(up.error.message);
  const { error } = await supabase.from("aula_materiais").insert({
    aula_id: aulaId,
    nome: file.name,
    storage_path: path,
    mime_type: file.type || null,
    tamanho: file.size,
  });
  if (error) throw error;
}

export async function anexarLink(aulaId: string, nome: string, url: string) {
  const { error } = await supabase.from("aula_materiais").insert({ aula_id: aulaId, nome, url });
  if (error) throw error;
}

export async function removerMaterial(m: Material) {
  if (m.storage_path) await supabase.storage.from(CONTEUDO_BUCKET).remove([m.storage_path]);
  await supabase.from("aula_materiais").delete().eq("id", m.id);
}

export async function urlDoMaterial(m: Material): Promise<string | null> {
  if (m.url) return m.url;
  if (!m.storage_path) return null;
  const { data } = await supabase.storage.from(CONTEUDO_BUCKET).createSignedUrl(m.storage_path, 3600);
  return data?.signedUrl ?? null;
}

// ---------------------------------------------------------------- progresso
export async function listarProgresso(userId: string): Promise<Set<string>> {
  const { data } = await supabase.from("aula_progresso").select("aula_id").eq("profile_id", userId);
  return new Set((data ?? []).map((r: any) => r.aula_id));
}

export async function marcarAssistida(aulaId: string, userId: string, assistida: boolean) {
  if (assistida) await supabase.from("aula_progresso").insert({ aula_id: aulaId, profile_id: userId });
  else await supabase.from("aula_progresso").delete().eq("aula_id", aulaId).eq("profile_id", userId);
}

export async function quemAssistiu(aulaId: string): Promise<{ profile_id: string; created_at: string; perfil?: { nome: string } }[]> {
  const { data } = await supabase
    .from("aula_progresso")
    .select("profile_id, created_at, perfil:profiles(nome)")
    .eq("aula_id", aulaId);
  return (data ?? []) as any;
}

// ---------------------------------------------------------------- comentários
export async function listarComentariosAula(aulaId: string): Promise<ComentarioAula[]> {
  const { data } = await supabase
    .from("aula_comentarios")
    .select("*, autor:profiles!autor_id(id, nome)")
    .eq("aula_id", aulaId)
    .order("created_at");
  return (data ?? []) as ComentarioAula[];
}

export async function comentarAula(aulaId: string, corpo: string) {
  if (!corpo.trim()) return;
  await supabase.from("aula_comentarios").insert({ aula_id: aulaId, autor_id: getCurrentUserId(), corpo: corpo.trim() });
}

// ---------------------------------------------------------------- vídeo
export type Embed =
  | { kind: "iframe"; src: string; provedor: string }
  | { kind: "video"; src: string; provedor: string }
  | { kind: "link"; src: string; provedor: string };

/** Converte o link colado em algo que dá para tocar na página. */
export function videoEmbed(url: string | null | undefined): Embed | null {
  if (!url?.trim()) return null;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtu.be") return { kind: "iframe", provedor: "YouTube", src: `https://www.youtube.com/embed/${u.pathname.slice(1)}` };
  if (host.endsWith("youtube.com")) {
    const id =
      u.searchParams.get("v") ||
      u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1];
    if (id) {
      const t = u.searchParams.get("t");
      return { kind: "iframe", provedor: "YouTube", src: `https://www.youtube.com/embed/${id}${t ? `?start=${parseInt(t, 10)}` : ""}` };
    }
  }
  if (host === "vimeo.com") {
    const id = u.pathname.match(/\/(\d+)/)?.[1];
    if (id) return { kind: "iframe", provedor: "Vimeo", src: `https://player.vimeo.com/video/${id}` };
  }
  if (host.endsWith("loom.com")) {
    const id = u.pathname.match(/\/(?:share|embed)\/([^/?]+)/)?.[1];
    if (id) return { kind: "iframe", provedor: "Loom", src: `https://www.loom.com/embed/${id}` };
  }
  if (host === "drive.google.com") {
    const id = u.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || u.searchParams.get("id");
    if (id) return { kind: "iframe", provedor: "Google Drive", src: `https://drive.google.com/file/d/${id}/preview` };
  }
  if (host.endsWith("sharepoint.com") || host.endsWith("microsoftstream.com") || host.endsWith("office.com")) {
    // Links de embed gerados no Stream/SharePoint ("Incorporar") tocam direto; links comuns abrem em nova aba.
    if (/embed/i.test(u.pathname) || u.searchParams.has("embed")) return { kind: "iframe", provedor: "Microsoft Stream", src: url };
    return { kind: "link", provedor: "Microsoft Stream / Teams", src: url };
  }
  if (/\.(mp4|webm|ogg|mov)$/i.test(u.pathname)) return { kind: "video", provedor: "Vídeo", src: url };
  return { kind: "link", provedor: host, src: url };
}
