import {
  BarChart3,
  BookMarked,
  BookOpenText,
  Boxes,
  CalendarClock,
  FolderKanban,
  Home,
  Lightbulb,
  ListOrdered,
  Map,
  Newspaper,
  Scale,
  Settings,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export type Migalha = { label: string; to?: string };
export type NavItem = { to: string; label: string; icon: LucideIcon; descricao: string };
export type NavGrupo = { titulo: string | null; itens: NavItem[] };

export const NAV_GRUPOS: NavGrupo[] = [
  {
    titulo: null,
    itens: [{ to: "/", label: "Início", icon: Home, descricao: "Mural de tudo que acontece no time" }],
  },
  {
    titulo: "Trabalho",
    itens: [
      { to: "/ideias", label: "Ideias", icon: Lightbulb, descricao: "Propostas e fluxo de aprovação" },
      { to: "/projetos", label: "Fila de projetos", icon: ListOrdered, descricao: "Ordem de desenvolvimento" },
      { to: "/roadmap", label: "Roadmap", icon: Map, descricao: "Linha do tempo por trimestre" },
      { to: "/quadros", label: "Quadros", icon: FolderKanban, descricao: "Kanban de processos" },
      { to: "/ritos", label: "Ritos", icon: CalendarClock, descricao: "Daily, planejamento, retro e encontros" },
    ],
  },
  {
    titulo: "Conhecimento",
    itens: [
      { to: "/conteudo", label: "Conteúdo", icon: BookOpenText, descricao: "Trilhas, gravações e materiais" },
      { to: "/sistemas", label: "Sistemas", icon: Boxes, descricao: "Catálogo de sistemas" },
      { to: "/decisoes", label: "Decisões", icon: Scale, descricao: "Decisões técnicas (ADR)" },
      { to: "/padroes", label: "Padrões", icon: BookMarked, descricao: "Como fazemos as coisas aqui" },
    ],
  },
  {
    titulo: "Gestão",
    itens: [
      { to: "/equipe", label: "Equipe", icon: UsersRound, descricao: "Capacidade e ausências" },
      { to: "/indicadores", label: "Indicadores", icon: BarChart3, descricao: "Números do time" },
      { to: "/status", label: "Status semanal", icon: Newspaper, descricao: "Resumo para enviar" },
      { to: "/config", label: "Configurações", icon: Settings, descricao: "Fluxo, pessoas, padrões e dados" },
    ],
  },
];

export const NAV: NavItem[] = NAV_GRUPOS.flatMap((g) => g.itens);

export function migalhaDaRota(path: string, extra?: Migalha[]): Migalha[] {
  const item = NAV.find((n) => n.to !== "/" && path.startsWith(n.to));
  const base: Migalha[] = [{ label: "Portal DEV", to: "/" }];
  if (item) base.push({ label: item.label, to: extra?.length ? item.to : undefined });
  return [...base, ...(extra ?? [])];
}
