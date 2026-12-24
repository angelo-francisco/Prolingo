import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bug,
  Flame,
  Footprints,
  GraduationCap,
  Lock,
  Network,
  Scissors,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { useAchievements } from '@/src/hooks/queries';
import { ProgressBar } from '@/src/components/ui/ProgressBar';
import { Modal } from '@/src/components/ui/Modal';
import { Button } from '@/src/components/ui/Button';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { ROUTES } from '@/src/types/navigation';
import type { Achievement, AchievementCategory, UserAchievement } from '@/src/types/domain';

const FILTERS: { id: 'all' | AchievementCategory; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'progresso', label: 'Progresso' },
  { id: 'ofensiva', label: 'Ofensiva' },
  { id: 'maestria', label: 'Maestria' },
  { id: 'competicao', label: 'Competição' },
];

function AchievementIcon({
  icon,
  className,
}: {
  icon: Achievement['icon'];
  className?: string;
}) {
  switch (icon) {
    case 'footprint':
      return <Footprints className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'network':
      return <Network className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'swords':
      return <Swords className={className} />;
    case 'graduation':
      return <GraduationCap className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'bug':
      return <Bug className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
  }
}

export function AchievementsPage() {
  const { data, isLoading, isError, refetch } = useAchievements();
  const [filter, setFilter] = useState<'all' | AchievementCategory>('all');
  const [selected, setSelected] = useState<{
    def: Achievement;
    ua: UserAchievement;
  } | null>(null);

  if (isLoading) return <LoadingState message="A carregar conquistas..." />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const uaMap = new Map(data.userAchievements.map((ua) => [ua.achievementId, ua]));
  const unlockedCount = data.userAchievements.filter((ua) => ua.unlocked).length;

  const visible = data.definitions.filter((def) => filter === 'all' || def.category === filter);

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <Link
          to={ROUTES.profile}
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-muted hover:text-ink self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar ao perfil
        </Link>

        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-ink">Conquistas</h1>
            <p className="text-sm text-muted">
              Marcos desbloqueados ao longo da tua jornada em Prolog.
            </p>
          </div>
          <span className="text-xs font-extrabold text-primary tabular-nums whitespace-nowrap">
            {unlockedCount}/{data.definitions.length} desbloqueadas
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-colors ${
                filter === item.id
                  ? 'bg-ink text-white'
                  : 'bg-surface text-muted shadow-soft hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {visible.map((def) => {
          const ua = uaMap.get(def.id) ?? {
            achievementId: def.id,
            unlocked: false,
            currentProgress: 0,
            currentLevel: 1,
          };

          return (
            <button
              key={def.id}
              type="button"
              onClick={() => setSelected({ def, ua })}
              className="bg-surface rounded-3xl shadow-soft p-5 text-left flex flex-col gap-3 hover:-translate-y-0.5 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                    ua.unlocked
                      ? 'bg-primary-soft text-primary'
                      : 'bg-surface-subtle text-muted'
                  }`}
                >
                  {ua.unlocked ? (
                    <AchievementIcon icon={def.icon} className="w-5 h-5" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                </div>
                <span
                  className={`text-[11px] font-extrabold uppercase tracking-wider ${
                    ua.unlocked ? 'text-success' : 'text-muted'
                  }`}
                >
                  {ua.unlocked ? 'Desbloqueada' : `Nível ${ua.currentLevel}/${def.maxLevel}`}
                </span>
              </div>

              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-ink">{def.title}</h2>
                <p className="text-xs text-muted">{def.description}</p>
              </div>

              <code className="font-code text-xs font-semibold bg-ground text-ink rounded-xl px-2.5 py-1.5 self-start">
                {def.codeBadge}
              </code>

              <div className="pt-1 flex flex-col gap-1">
                <ProgressBar
                  value={ua.currentProgress}
                  max={def.target}
                  tone={ua.unlocked ? 'success' : 'primary'}
                  ariaLabel={def.title}
                />
                <span className="text-[11px] font-bold text-muted tabular-nums text-right">
                  {Math.min(ua.currentProgress, def.target)}/{def.target}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        subtitle={
          selected?.ua.unlocked
            ? 'Conquista desbloqueada'
            : selected
            ? `Em progresso · Nível ${selected.ua.currentLevel}/${selected.def.maxLevel}`
            : undefined
        }
        title={selected?.def.title ?? ''}
      >
        {selected && (
          <div className="flex flex-col gap-4">
            <code className="font-code text-sm bg-surface-butter text-butter-ink rounded-2xl p-4">
              {selected.def.codeBadge}
            </code>
            <p className="text-sm text-muted">{selected.def.description}</p>
            <ProgressBar
              value={selected.ua.currentProgress}
              max={selected.def.target}
              tone={selected.ua.unlocked ? 'success' : 'primary'}
              height="md"
              ariaLabel={selected.def.title}
            />
            <Button variant="primary" fullWidth onClick={() => setSelected(null)}>
              Fechar
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
