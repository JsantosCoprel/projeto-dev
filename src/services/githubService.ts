/**
 * Integração com GitHub pela API pública (direto do navegador).
 * Convenção: o código do projeto (ex.: DEV-12) aparece no nome da branch e/ou
 * no título do pull request — `feat/DEV-12-tela-faturas`.
 * Repositórios privados precisam de um token (Configurações → Integrações),
 * guardado só neste navegador.
 */
import { lerConfig } from "@/services/configService";

export type PullRequest = {
  numero: number;
  titulo: string;
  url: string;
  estado: "aberto" | "mesclado" | "fechado";
  branch: string;
  autor: string;
  atualizado_em: string;
};

export function repoDoLink(url: string | null | undefined): { owner: string; repo: string } | null {
  if (!url) return null;
  const m = url.match(/github\.com[/:]([^/]+)\/([^/#?]+?)(?:\.git)?(?:[/#?].*)?$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export async function pullRequestsDoProjeto(repositorio: string, codigo: string): Promise<PullRequest[]> {
  const r = repoDoLink(repositorio);
  if (!r) throw new Error("O repositório não é um link do GitHub (github.com/dono/repo).");
  const cfg = await lerConfig();
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (cfg.github_token) headers.Authorization = `Bearer ${cfg.github_token}`;
  const res = await fetch(`https://api.github.com/repos/${r.owner}/${r.repo}/pulls?state=all&per_page=100`, { headers });
  if (res.status === 404) throw new Error("Repositório não encontrado (se for privado, configure um token em Configurações → Integrações).");
  if (res.status === 403) throw new Error("Limite da API do GitHub atingido. Configure um token em Configurações → Integrações.");
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}.`);
  const lista = (await res.json()) as any[];
  const alvo = codigo.toLowerCase();
  return lista
    .filter((pr) => `${pr.title} ${pr.head?.ref ?? ""}`.toLowerCase().includes(alvo))
    .map((pr) => ({
      numero: pr.number,
      titulo: pr.title,
      url: pr.html_url,
      estado: pr.merged_at ? "mesclado" : pr.state === "open" ? "aberto" : "fechado",
      branch: pr.head?.ref ?? "",
      autor: pr.user?.login ?? "",
      atualizado_em: pr.updated_at,
    }));
}

/** Para onde o cartão deve ir conforme os PRs: aberto → revisão; todos mesclados → concluído. */
export function etapaSugerida(prs: PullRequest[]): "revisao" | "concluido" | null {
  if (!prs.length) return null;
  if (prs.some((p) => p.estado === "aberto")) return "revisao";
  if (prs.some((p) => p.estado === "mesclado")) return "concluido";
  return null;
}

export function nomeDeBranch(codigo: string, titulo: string) {
  const slug = titulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `feat/${codigo}-${slug}`;
}
