import {
  BookOpenText,
  FolderKanban,
  Home,
  Lightbulb,
  ListOrdered,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type Migalha = { label: string; to?: string };
export type NavItem = { to: string; label: string; icon: LucideIcon; descricao: string };

export const NAV: NavItem[] = [
  { to: "/", label: "Início", icon: Home, descricao: "Mural de tudo que acontece no time" },
  { to: "/ideias", label: "Ideias", icon: Lightbulb, descricao: "Propostas e fluxo de aprovação" },
  { to: "/projetos", label: "Fila de projetos", icon: ListOrdered, descricao: "Ordem de desenvolvimento" },
  { to: "/quadros", label: "Quadros", icon: FolderKanban, descricao: "Kanban de processos" },
  { to: "/conteudo", label: "Conteúdo", icon: BookOpenText, descricao: "Trilhas, gravações e materiais" },
  { to: "/config", label: "Configurações", icon: Settings, descricao: "Fluxo, pessoas e dados" },
];

export function migalhaDaRota(path: string, extra?: Migalha[]): Migalha[] {
  const item = NAV.find((n) => n.to !== "/" && path.startsWith(n.to));
  const base: Migalha[] = [{ label: "Portal DEV", to: "/" }];
  if (item) base.push({ label: item.label, to: extra?.length ? item.to : undefined });
  return [...base, ...(extra ?? [])];
}
