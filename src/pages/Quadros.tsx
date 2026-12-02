import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, Star, Users, KanbanSquare, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  PageShell,
  PageHeader,
  EmptyState,
  LoadingSkeleton,
} from "@/components/shell";
import { migalhaDaRota } from "@/config/navigation";
import type { Tables } from "@/integrations/supabase/types";
import { slugify } from "@/lib/kanban";
import {
  lerTimeFavorito,
  limparTimeFavorito,
  ordenarTimesComFavorito,
  salvarTimeFavorito,
} from "@/lib/team-prefs";
import { cn } from "@/lib/utils";
import {
  adicionarMembroAoTime,
  buscarPerfilPorEmail,
  criarBoard,
  criarTime,
  fetchTeamBoards,
  fetchTeamsAndMemberships,
} from "@/services/kanbanService";
import {
  BuscarCardsDialog,
  useBuscarCardsShortcut,
} from "@/components/kanban/BuscarCardsDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Team = Tables<"teams">;
type Board = Tables<"boards">;

export default function Quadros() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const escolherTime = searchParams.get("escolher") === "1";
  const queryClient = useQueryClient();
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [favoriteTeamId, setFavoriteTeamId] = useState<string | null>(() =>
    user ? lerTimeFavorito(user.id) : null,
  );
  const [showTeamForm, setShowTeamForm] = useState(false);
  const [showBoardForm, setShowBoardForm] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [teamNome, setTeamNome] = useState("");
  const [teamDesc, setTeamDesc] = useState("");
  const [boardNome, setBoardNome] = useState("");
  const [boardDesc, setBoardDesc] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [buscarCardsOpen, setBuscarCardsOpen] = useState(false);
  const openBuscarCards = useCallback(() => setBuscarCardsOpen(true), []);
  useBuscarCardsShortcut(openBuscarCards);

  useEffect(() => {
    if (!user) {
      setFavoriteTeamId(null);
      return;
    }
    setFavoriteTeamId(lerTimeFavorito(user.id));
  }, [user]);

  const teamsQuery = useQuery({
    queryKey: ["quadros-teams", user?.id, isAdmin],
    queryFn: () => fetchTeamsAndMemberships(user!.id, isAdmin),
    enabled: !!user,
  });
  const teamsRaw = useMemo(() => teamsQuery.data?.teams || [], [teamsQuery.data]);
  const teams = useMemo(
    () => ordenarTimesComFavorito(teamsRaw, favoriteTeamId),
    [teamsRaw, favoriteTeamId],
  );
  const memberships = useMemo(() => teamsQuery.data?.memberships || [], [teamsQuery.data]);

  // Time ativo: mantém seleção; senão favorito (se membro); senão primeiro da lista.
  useEffect(() => {
    if (!teamsQuery.data) return;
    setActiveTeamId((prev) => {
      if (prev && teamsRaw.some((t) => t.id === prev)) return prev;
      if (favoriteTeamId && teamsRaw.some((t) => t.id === favoriteTeamId)) {
        return favoriteTeamId;
      }
      return teams[0]?.id ?? null;
    });
  }, [teamsQuery.data, teams, teamsRaw, favoriteTeamId]);

  const boardsQuery = useQuery({
    queryKey: ["quadros-boards", activeTeamId],
    queryFn: () => fetchTeamBoards(activeTeamId as string),
    enabled: !!activeTeamId && !!user,
  });
  const boards = boardsQuery.data || [];

  // Time favorito com exatamente 1 quadro → entra direto no board.
  // `?escolher=1` (Voltar) mantém a lista para trocar de time.
  useEffect(() => {
    if (escolherTime) return;
    if (!favoriteTeamId || activeTeamId !== favoriteTeamId) return;
    if (!boardsQuery.isSuccess) return;
    if (boards.length !== 1) return;
    navigate(`/quadros/board/${boards[0].id}`, { replace: true });
  }, [
    escolherTime,
    favoriteTeamId,
    activeTeamId,
    boardsQuery.isSuccess,
    boards,
    navigate,
  ]);

  const autoAbrindoFavorito =
    !escolherTime &&
    !!favoriteTeamId &&
    activeTeamId === favoriteTeamId &&
    (boardsQuery.isLoading ||
      (boardsQuery.isSuccess && boards.length === 1));

  const loading = teamsQuery.isLoading || autoAbrindoFavorito;

  const activeTeam = useMemo(
    () => teams.find((t) => t.id === activeTeamId) || null,
    [teams, activeTeamId]
  );

  const toggleFavoriteTeam = (teamId: string) => {
    if (!user) return;
    const next = favoriteTeamId === teamId ? null : teamId;
    if (next) {
      salvarTimeFavorito(user.id, next);
      setFavoriteTeamId(next);
      setActiveTeamId(next);
      toast.success("Time padrão salvo — se tiver um quadro, abre direto");
    } else {
      limparTimeFavorito(user.id);
      setFavoriteTeamId(null);
      toast.message("Time padrão removido");
    }
  };

  const myRole = useMemo(() => {
    if (!activeTeamId) return null;
    return memberships.find((m) => m.team_id === activeTeamId)?.role ?? null;
  }, [memberships, activeTeamId]);

  const canManageMembers = Boolean(activeTeamId && (isAdmin || myRole));

  const createTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !teamNome.trim()) return;
    if (!isAdmin) {
      toast.error("Apenas administradores do sistema podem criar times.");
      return;
    }
    setSaving(true);
    const slug = slugify(teamNome) || `time-${Date.now()}`;
    const { data, error } = await criarTime({
      nome: teamNome.trim(),
      slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`,
      descricao: teamDesc.trim() || null,
      createdBy: user.id,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Time criado");
    setShowTeamForm(false);
    setTeamNome("");
    setTeamDesc("");
    setActiveTeamId(data.id);
    await queryClient.invalidateQueries({ queryKey: ["quadros-teams"] });
  };

  const createBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeTeamId || !boardNome.trim()) return;
    setSaving(true);
    const { data, error } = await criarBoard({
      teamId: activeTeamId,
      nome: boardNome.trim(),
      descricao: boardDesc.trim() || null,
      createdBy: user.id,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Quadro criado");
    setShowBoardForm(false);
    setBoardNome("");
    setBoardDesc("");
    await queryClient.invalidateQueries({ queryKey: ["quadros-boards", activeTeamId] });
    navigate(`/quadros/board/${data.id}`);
  };

  const addMemberByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeamId || !inviteEmail.trim()) return;
    setSaving(true);
    const { data: profile, error: pErr } = await buscarPerfilPorEmail(
      inviteEmail.trim().toLowerCase(),
    );
    if (pErr || !profile) {
      setSaving(false);
      toast.error("Usuário não encontrado. A pessoa precisa ter conta no sistema.");
      return;
    }
    const { error } = await adicionarMembroAoTime({
      teamId: activeTeamId,
      profileId: profile.id,
      role: "member",
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${profile.nome || profile.email} adicionado ao time`);
    setInviteEmail("");
  };

  // Cada time tem um quadro só: o botão de criar some quando ele já existe.
  const timeJaTemQuadro = boards.length > 0;

  if (loading) {
    return (
      <>
        <PageShell
          header={
            <PageHeader breadcrumb={migalhaDaRota("/quadros")} title="Quadros" />
          }
        >
          <LoadingSkeleton variant="cards" label="Carregando quadros…" />
        </PageShell>
        <BuscarCardsDialog open={buscarCardsOpen} onOpenChange={setBuscarCardsOpen} />
      </>
    );
  }

  return (
    <PageShell
      header={
        <PageHeader
          breadcrumb={migalhaDaRota("/quadros")}
          title="Quadros"
          description="Kanban interno. Cada time tem um quadro, com as mesmas etapas."
          primaryAction={
            activeTeamId && !timeJaTemQuadro ? (
              <Button className="gap-1.5" onClick={() => setShowBoardForm(true)}>
                <Plus className="h-4 w-4" />
                Criar quadro do time
              </Button>
            ) : undefined
          }
          secondaryActions={
            <>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setBuscarCardsOpen(true)}
                title="Buscar cards (/)"
              >
                <Search className="h-4 w-4" />
                Buscar
              </Button>
              {isAdmin ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => setShowTeamForm(true)}
                >
                  <Users className="h-4 w-4" />
                  Novo time
                </Button>
              ) : null}
            </>
          }
        />
      }
    >
      <div className="space-y-6">
      {teams.length === 0 ? (
        <EmptyState
          icon={<KanbanSquare />}
          title={
            isAdmin ? "Nenhum time ainda" : "Você ainda não está em nenhum time"
          }
          description={
            isAdmin
              ? "Crie o primeiro time para organizar os quadros, ou rode supabase/quadros-padrao.sql para deixar os times padrão prontos."
              : "Peça a um administrador para vincular você a um time. Depois disso, qualquer membro pode convidar colegas e trabalhar nos cartões."
          }
          action={
            isAdmin ? (
              <Button size="sm" onClick={() => setShowTeamForm(true)}>
                Criar primeiro time
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Seus times
            </p>
            <p className="text-caption text-muted-foreground mb-2">
              Estrela = time padrão. Com um quadro só, Quadros abre nele; Voltar lista os times de novo.
            </p>
            <div className="flex flex-wrap gap-2">
              {teams.map((team) => {
                const isActive = activeTeamId === team.id;
                const isFav = favoriteTeamId === team.id;
                return (
                  <div
                    key={team.id}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card border-border/70 text-foreground",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTeamId(team.id)}
                      className={cn(
                        "px-3 py-2 rounded-full text-left",
                        !isActive && "hover:border-primary/40",
                      )}
                    >
                      {team.nome}
                    </button>
                    <button
                      type="button"
                      title={isFav ? "Remover time padrão" : "Definir como time padrão"}
                      aria-label={isFav ? "Remover time padrão" : "Definir como time padrão"}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoriteTeam(team.id);
                      }}
                      className={cn(
                        "mr-1.5 rounded-full p-1 transition-colors",
                        isActive
                          ? "hover:bg-white/15"
                          : "hover:bg-muted text-muted-foreground hover:text-amber-500",
                      )}
                    >
                      <Star
                        className={cn(
                          "h-3.5 w-3.5",
                          isFav && "fill-amber-400 text-amber-400",
                          isFav && isActive && "fill-amber-300 text-amber-300",
                        )}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {activeTeam && (
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="surface-panel p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">{activeTeam.nome}</h2>
                  <p className="text-sm text-muted-foreground">
                    {activeTeam.descricao || "Sem descrição"}
                    {!isAdmin && (
                      <>
                        {" "}
                        · seu papel:{" "}
                        <span className="font-medium text-foreground">{myRole || "membro"}</span>
                      </>
                    )}
                  </p>
                </div>
                {canManageMembers && (
                  <Button variant="outline" size="sm" onClick={() => setShowMembers(true)}>
                    <Users className="h-4 w-4 mr-1" />
                    Gerenciar membros
                  </Button>
                )}
              </div>

              {boards.length === 0 ? (
                <EmptyState
                  icon={<KanbanSquare />}
                  title="Nenhum quadro neste time"
                  description="Cada time tem um quadro, criado com as etapas padrão: Informações, Backlog, Em andamento, Em aprovação e Finalizado."
                  action={
                    <Button size="sm" className="gap-1.5" onClick={() => setShowBoardForm(true)}>
                      <Plus className="h-4 w-4" />
                      Criar quadro do time
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {boards.map((board) => (
                    <Link
                      key={board.id}
                      to={`/quadros/board/${board.id}`}
                      className="group rounded-xl border border-gray-800/60 bg-gray-900/30 text-white p-5 transition-colors hover:border-gray-700 min-h-[140px] flex flex-col justify-between"
                    >
                      <div>
                        <h3 className="font-semibold text-lg leading-snug">{board.nome}</h3>
                        {board.descricao && (
                          <p className="text-sm text-white/70 mt-1 line-clamp-2">{board.descricao}</p>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-sm text-coprel-lime mt-4">
                        Abrir quadro
                        <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </motion.section>
          )}
        </>
      )}

      <Dialog open={showTeamForm} onOpenChange={setShowTeamForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo time</DialogTitle>
          </DialogHeader>
          <form onSubmit={createTeam} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="team-nome">Nome</Label>
              <Input
                id="team-nome"
                value={teamNome}
                onChange={(e) => setTeamNome(e.target.value)}
                placeholder="Ex.: Comunicação"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="team-desc">Descrição</Label>
              <Textarea
                id="team-desc"
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
                placeholder="Opcional"
              />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Criar time"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showBoardForm} onOpenChange={setShowBoardForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo quadro {activeTeam ? `· ${activeTeam.nome}` : ""}</DialogTitle>
          </DialogHeader>
          <form onSubmit={createBoard} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="board-nome">Nome do quadro</Label>
              <Input
                id="board-nome"
                value={boardNome}
                onChange={(e) => setBoardNome(e.target.value.toUpperCase())}
                placeholder="Ex.: MARKETING"
                required
              />
              <p className="text-xs text-muted-foreground">
                Nome padronizado em maiúsculas.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="board-desc">Descrição</Label>
              <Textarea
                id="board-desc"
                value={boardDesc}
                onChange={(e) => setBoardDesc(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={saving || !activeTeamId}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Criar quadro"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showMembers} onOpenChange={setShowMembers}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Membros · {activeTeam?.nome}</DialogTitle>
          </DialogHeader>
          <form onSubmit={addMemberByEmail} className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Qualquer membro do time pode convidar pelo e-mail da conta.
            </p>
            <div className="flex gap-2">
              <Input
                type="email"
                placeholder="email@coprel.com.br"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
              />
              <Button type="submit" disabled={saving}>
                Adicionar
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      </div>
      <BuscarCardsDialog open={buscarCardsOpen} onOpenChange={setBuscarCardsOpen} />
    </PageShell>
  );
}
