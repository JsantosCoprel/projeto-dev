import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronsUpDown, FlaskConical, Menu, X } from "lucide-react";
import { NAV, NAV_GRUPOS } from "@/config/navigation";
import { BuscaGlobal } from "@/components/layout/BuscaGlobal";
import { useAuth } from "@/contexts/AuthContext";
import { PAPEL_LABEL } from "@/services/pessoasService";
import { listarNotificacoes, marcarNotificacoesLidas } from "@/services/atividadesService";
import { PessoaAvatar, tempoRelativo } from "@/components/common";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 px-4 py-4">
      <img src="/coprel-logo-branco.png" alt="Coprel" className="h-10 w-auto" />
      <div className="leading-tight">
        <span className="block rounded-full border border-gray-700 bg-gray-800/50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-gray-300">
          Portal DEV
        </span>
      </div>
    </Link>
  );
}

function Navegacao({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5 overflow-y-auto px-2 pb-2">
      {NAV_GRUPOS.map((g) => (
        <div key={g.titulo ?? "topo"} className={g.titulo ? "mt-4" : undefined}>
          {g.titulo && <p className="mb-1 px-3 text-[10px] font-medium uppercase tracking-[0.14em] text-gray-600">{g.titulo}</p>}
          {g.itens.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              "group relative flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors",
              isActive ? "bg-gray-800/60 text-white" : "text-white/60 hover:bg-gray-800/40 hover:text-white",
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-coprel-lime" />}
              <item.icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </>
          )}
        </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

function SeletorUsuario() {
  const { profile, perfis, trocarUsuario } = useAuth();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-2 rounded-lg border border-gray-800 bg-gray-900/40 p-2 text-left transition-colors hover:bg-gray-800/50">
          <PessoaAvatar id={profile?.id} nome={profile?.nome} className="h-8 w-8" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{profile?.nome ?? "—"}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {profile ? PAPEL_LABEL[profile.papel] : ""}
            </p>
          </div>
          <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Usando como (modo teste)</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {perfis.map((p) => (
          <DropdownMenuItem key={p.id} onClick={() => trocarUsuario(p.id)} className={cn(p.id === profile?.id && "bg-accent")}>
            <PessoaAvatar id={p.id} nome={p.nome} className="h-6 w-6" />
            <div className="min-w-0">
              <p className="truncate text-sm">{p.nome}</p>
              <p className="text-[11px] text-muted-foreground">{PAPEL_LABEL[p.papel]}</p>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Sino() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["notificacoes", user?.id],
    queryFn: () => listarNotificacoes(user!.id),
    enabled: !!user,
    refetchInterval: 15_000,
  });
  const lista = q.data ?? [];
  const naoLidas = lista.filter((n) => !n.read_at).length;
  const abrir = (o: boolean) => {
    setOpen(o);
    if (!o && naoLidas && user) void marcarNotificacoesLidas(user.id).then(() => qc.invalidateQueries({ queryKey: ["notificacoes"] }));
  };
  return (
    <Popover open={open} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <button className="relative rounded-full p-2 transition-colors hover:bg-gray-800/50" aria-label="Notificações">
          <Bell className="h-5 w-5 text-white/70" />
          {naoLidas > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coprel-lime px-1 text-[10px] font-bold text-black">
              {naoLidas}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="border-b px-4 py-3 text-sm font-semibold">Notificações</div>
        <div className="max-h-[60vh] overflow-y-auto">
          {lista.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nada por aqui.</p>}
          {lista.map((n) => {
            const link = n.link ?? (n.board_id ? `/quadros/board/${n.board_id}${n.card_id ? `?card=${n.card_id}` : ""}` : null);
            return (
              <button
                key={n.id}
                className={cn("flex w-full gap-3 border-b px-4 py-3 text-left hover:bg-accent", !n.read_at && "bg-white/[0.03]")}
                onClick={() => {
                  abrir(false);
                  if (link) navigate(link);
                }}
              >
                <PessoaAvatar id={n.actor_id} nome={n.actor?.nome} className="h-7 w-7" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{n.actor?.nome ?? "Alguém"}</span>{" "}
                    <span className="text-muted-foreground">{textoNotificacao(n.type)}</span>
                  </p>
                  {n.card?.titulo && <p className="truncate text-xs font-medium">{n.card.titulo}</p>}
                  {n.preview && <p className="line-clamp-2 text-xs text-muted-foreground">{n.preview}</p>}
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{tempoRelativo(n.created_at)}</p>
                </div>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function textoNotificacao(t: string) {
  switch (t) {
    case "mention_description":
    case "mention_comment":
      return "mencionou você";
    case "comment_reply":
      return "respondeu seu comentário";
    case "card_member_added":
      return "adicionou você a um cartão";
    case "card_shared":
      return "compartilhou um cartão";
    case "checklist_assigned":
      return "atribuiu um item a você";
    case "checklist_ready":
      return "liberou um item para você";
    case "ideia_aprovacao":
      return "· aprovação pendente";
    case "ideia_decisao":
      return "· decisão na sua ideia";
    case "projeto":
      return "· projeto";
    default:
      return "";
  }
}

export function AppLayout() {
  const location = useLocation();
  const [menuAberto, setMenuAberto] = useState(false);
  const telaCheia = location.pathname.startsWith("/quadros/board/");

  return (
    <div className="flex h-screen overflow-hidden bg-black text-white">
      {/* Sidebar desktop */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-gray-800/50 bg-black lg:flex">
        <Logo />
        <Navegacao />
        <div className="mt-auto space-y-2 p-3">
          <div className="flex items-center gap-1.5 rounded-full border border-gray-800 bg-gray-900/40 px-3 py-1.5 text-[11px] text-gray-400">
            <FlaskConical className="h-3.5 w-3.5" />
            Modo teste · dados neste navegador
          </div>
          <SeletorUsuario />
        </div>
      </aside>

      {/* Sidebar mobile */}
      {menuAberto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMenuAberto(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-gray-800/50 bg-black/95 shadow-xl backdrop-blur-md animate-[slideDown_0.3s_ease-out]">
            <div className="flex items-center justify-between pr-2">
              <Logo />
              <button onClick={() => setMenuAberto(false)} className="p-2" aria-label="Fechar menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <Navegacao onNavigate={() => setMenuAberto(false)} />
            <div className="mt-auto p-3">
              <SeletorUsuario />
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-gray-800/50 bg-black/80 px-6 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <button className="rounded p-1.5 hover:bg-accent lg:hidden" onClick={() => setMenuAberto(true)} aria-label="Abrir menu">
              <Menu className="h-5 w-5" />
            </button>
            <p className="hidden text-sm text-white/50 xl:block">
              {NAV.find((n) => (n.to === "/" ? location.pathname === "/" : location.pathname.startsWith(n.to)))?.descricao}
            </p>
          </div>
          <div className="flex flex-1 items-center justify-end gap-3">
            <BuscaGlobal />
            <Sino />
          </div>
        </header>
        <main className={cn("flex min-h-0 flex-1 flex-col", telaCheia ? "overflow-hidden" : "overflow-y-auto")}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
