import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Edit2,
  Flame,
  Footprints,
  GraduationCap,
  Network,
  Settings,
  Swords,
  Zap,
} from 'lucide-react';
import {
  useAchievements,
  useCourse,
  useRecentActivity,
  useUpdateProfileMutation,
  useUserProfile,
  useUserStats,
} from '@/src/hooks/queries';
import { Avatar } from '@/src/components/ui/Avatar';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { Button } from '@/src/components/ui/Button';
import { ProgressBar } from '@/src/components/ui/ProgressBar';
import { Modal } from '@/src/components/ui/Modal';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { useUiStore } from '@/src/stores/uiStore';
import { formatLearningTime, formatNumberPt } from '@/src/engine/levelEngine';
import { getWeekdayIndexMondayFirst } from '@/src/engine/streakEngine';
import { formatMemberSince } from '@/src/lib/dateFormat';
import { updateProfileSchema } from '@/src/validation/schemas';
import { ROUTES } from '@/src/types/navigation';
import type { AvatarKey } from '@/src/types/domain';

const WEEK_DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const AVATAR_OPTIONS: { key: AvatarKey; label: string }[] = [
  { key: 'lucas', label: 'Lucas' },
  { key: 'karenm', label: 'Karenm' },
  { key: 'owl', label: 'Coruja' },
  { key: 'morcela', label: 'Morcela' },
];

export function ProfilePage() {
  const navigate = useNavigate();
  const { data: user, isLoading, isError, refetch } = useUserProfile();
  const { data: stats } = useUserStats();
  const { data: activities } = useRecentActivity();
  const { data: course } = useCourse();
  const { data: achievementsData } = useAchievements();
  const updateProfileMutation = useUpdateProfileMutation();
  const showToast = useUiStore((s) => s.showToast);

  const [editOpen, setEditOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const allLessons = useMemo(
    () => course?.chapters.flatMap((c) => c.units.flatMap((u) => u.lessons)) ?? [],
    [course]
  );
  const completedCount = useMemo(
    () => allLessons.filter((l) => l.status === 'completed').length,
    [allLessons]
  );
  const unlockedIds = useMemo(
    () =>
      new Set(
        achievementsData?.userAchievements
          .filter((ua) => ua.unlocked)
          .map((ua) => ua.achievementId)
      ),
    [achievementsData]
  );
  const previewAchievements = useMemo(
    () => achievementsData?.definitions.slice(0, 6) ?? [],
    [achievementsData]
  );
  const daysCompletedThisWeek = useMemo(
    () => stats?.weekDaysCompleted.filter(Boolean).length ?? 0,
    [stats?.weekDaysCompleted]
  );
  const recentActivities = useMemo(
    () => (activities ?? []).slice(0, 4),
    [activities]
  );
  const todayIdx = getWeekdayIndexMondayFirst(new Date());

  if (isLoading) return <LoadingState message="A carregar perfil..." />;
  if (isError || !user || !stats) return <ErrorState onRetry={() => void refetch()} />;

  function openEditModal() {
    if (!user) return;
    setDisplayName(user.displayName);
    setUsername(user.username.replace(/^@+/, ''));
    setFormErrors({});
    setEditOpen(true);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    const cleanedUsername = username.replace(/^@+/, '');
    const parsed = updateProfileSchema.safeParse({ displayName, username: cleanedUsername });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0] ?? 'form')] = issue.message;
      }
      setFormErrors(next);
      return;
    }
    await updateProfileMutation.mutateAsync(parsed.data);
    setEditOpen(false);
    showToast('Perfil atualizado!', 'success');
  }

  async function handleSelectAvatar(avatarKey: AvatarKey) {
    await updateProfileMutation.mutateAsync({ avatarKey });
    setAvatarOpen(false);
    showToast('Avatar alterado!', 'success');
  }

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-7">
      {/* Header */}
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <OwlMascot size="sm" />
          <span className="font-display text-xl font-bold text-ink">Perfil</span>
        </div>
        <button
          type="button"
          onClick={() => navigate(ROUTES.settings)}
          aria-label="Definições"
          className="w-10 h-10 rounded-full bg-surface shadow-soft text-muted hover:text-ink flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      {/* Centered Identity (no city/country/GPS) */}
      <section className="flex flex-col items-center text-center gap-3.5 pt-1">
        <button
          type="button"
          onClick={() => setAvatarOpen(true)}
          aria-label="Alterar avatar"
          className="relative rounded-full bg-surface p-1.5 shadow-soft hover:scale-105 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Avatar
            avatarKey={user.avatarKey}
            photoURL={user.photoURL}
            name={user.displayName}
            size="xl"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-primary text-white shadow-soft flex items-center justify-center"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </span>
        </button>

        <div className="space-y-1">
          <div className="flex items-center justify-center gap-2.5">
            <h1 className="font-display text-3xl font-bold text-ink">{user.displayName}</h1>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-primary-soft text-primary-soft-ink">
              Nível {stats.level}
            </span>
          </div>
          <p className="text-sm font-medium text-muted">
            {user.username.startsWith('@') ? user.username : `@${user.username}`} ·{' '}
            {formatMemberSince(user.joinedAt)}
          </p>
        </div>

        <Button variant="primary" size="md" onClick={openEditModal}>
          Editar perfil
        </Button>
      </section>

      {/* 4-column Stats Strip */}
      <section
        aria-label="Estatísticas de aprendizagem"
        className="bg-surface rounded-3xl shadow-soft grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border-hairline py-4"
      >
        <div className="flex flex-col items-center text-center px-3 py-2 gap-1">
          <Zap className="w-5 h-5 text-primary fill-primary" />
          <span className="font-display text-xl font-bold text-ink tabular-nums">
            {formatNumberPt(stats.totalXp)}
          </span>
          <span className="text-xs font-bold text-muted">XP Total</span>
        </div>
        <div className="flex flex-col items-center text-center px-3 py-2 gap-1">
          <Flame className="w-5 h-5 text-amber-600 fill-amber-500" />
          <span className="font-display text-xl font-bold text-ink tabular-nums">
            {stats.streakDays} {stats.streakDays === 1 ? 'dia' : 'dias'}
          </span>
          <span className="text-xs font-bold text-muted">Ofensiva</span>
        </div>
        <div className="flex flex-col items-center text-center px-3 py-2 gap-1">
          <CheckCircle2 className="w-5 h-5 text-success" />
          <span className="font-display text-xl font-bold text-ink tabular-nums">
            {stats.completedLessonsCount}
          </span>
          <span className="text-xs font-bold text-muted">Lições</span>
        </div>
        <div className="flex flex-col items-center text-center px-3 py-2 gap-1">
          <Clock className="w-5 h-5 text-muted" />
          <span className="font-display text-xl font-bold text-ink tabular-nums">
            {formatLearningTime(stats.learningMinutes)}
          </span>
          <span className="text-xs font-bold text-muted">Tempo</span>
        </div>
      </section>

      {/* Weekly Streak Strip (live Monday-Sunday calendar state) */}
      <section className="bg-surface rounded-3xl shadow-soft p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">Ofensiva Semanal</h2>
            <p className="text-xs sm:text-sm text-muted">
              {daysCompletedThisWeek} de 7 dias · Meta diária de {user.dailyXpGoal} XP · {stats.todayXp} XP hoje
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-butter text-butter-ink text-xs font-extrabold tabular-nums">
            <Flame className="w-4 h-4 text-primary fill-primary" />
            {stats.streakDays} {stats.streakDays === 1 ? 'dia' : 'dias'}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {WEEK_DAYS.map((day, idx) => {
            const done = Boolean(stats.weekDaysCompleted[idx]);
            const isToday = idx === todayIdx;
            return (
              <div
                key={day}
                aria-label={`${day}: ${done ? 'concluído' : 'pendente'}${isToday ? ' (hoje)' : ''}`}
                className={`rounded-2xl py-3 flex flex-col items-center gap-1.5 ${
                  isToday && done
                    ? 'bg-primary text-white'
                    : isToday
                    ? 'bg-primary-soft text-[#C2410C] ring-2 ring-primary/40'
                    : done
                    ? 'bg-surface-butter text-butter-ink'
                    : 'bg-surface-subtle text-muted'
                }`}
              >
                <span className="text-[11px] font-extrabold uppercase">{day}</span>
                {done ? (
                  isToday ? (
                    <Flame className="w-5 h-5 fill-white" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-success" />
                  )
                ) : (
                  <span
                    className={`w-5 h-5 rounded-full border-2 ${
                      isToday ? 'border-primary/50' : 'border-muted/30'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Learning Progress */}
          <section className="bg-surface rounded-3xl shadow-soft p-6 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
                  A minha jornada
                </p>
                <h2 className="font-display text-2xl font-bold text-ink">
                  {course?.title ?? 'Prolog Essencial'}
                </h2>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-sm font-extrabold text-ink">
                  {completedCount}/{allLessons.length} lições
                </p>
                <p className="text-xs font-bold text-muted">
                  {Math.round((completedCount / Math.max(1, allLessons.length)) * 100)}% do curso
                </p>
              </div>
            </div>
            <ProgressBar
              value={completedCount}
              max={Math.max(1, allLessons.length)}
              height="md"
              ariaLabel="Progresso do curso"
            />
            <div className="flex justify-end">
              <Link
                to={ROUTES.map}
                className="inline-flex items-center gap-1.5 text-sm font-extrabold text-primary hover:opacity-80"
              >
                Continuar a aprender
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </section>

          {/* Achievements Preview */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-xl font-semibold text-ink">Conquistas</h2>
              <Link
                to={ROUTES.achievements}
                className="text-sm font-extrabold text-primary hover:opacity-80"
              >
                Ver todas
              </Link>
            </div>

            <div className="bg-surface rounded-3xl shadow-soft p-5 grid grid-cols-3 sm:grid-cols-6 gap-4">
              {previewAchievements.map((ach) => {
                const isUnlocked = unlockedIds.has(ach.id);
                return (
                  <Link
                    key={ach.id}
                    to={ROUTES.achievements}
                    className="flex flex-col items-center text-center gap-2 group"
                  >
                    <div
                      className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform group-hover:scale-105 ${
                        isUnlocked
                          ? 'bg-primary-soft text-primary'
                          : 'bg-surface-subtle text-muted opacity-60'
                      }`}
                    >
                      {ach.icon === 'footprint' ? (
                        <Footprints className="w-5 h-5" />
                      ) : ach.icon === 'flame' ? (
                        <Flame className="w-5 h-5" />
                      ) : ach.icon === 'network' ? (
                        <Network className="w-5 h-5" />
                      ) : ach.icon === 'zap' ? (
                        <Zap className="w-5 h-5" />
                      ) : ach.icon === 'swords' ? (
                        <Swords className="w-5 h-5" />
                      ) : (
                        <GraduationCap className="w-5 h-5" />
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-bold leading-tight ${
                        isUnlocked ? 'text-ink' : 'text-muted'
                      }`}
                    >
                      {ach.title}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Recent Activity */}
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-xl font-semibold text-ink px-1">Atividade recente</h2>
            <div className="bg-surface rounded-3xl shadow-soft divide-y divide-border-hairline px-5">
              {recentActivities.length === 0 ? (
                <p className="py-5 text-sm font-medium text-muted text-center">
                  Completa a tua primeira lição para veres a tua atividade aqui.
                </p>
              ) : (
                recentActivities.map((item) => (
                  <div key={item.id} className="py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {item.kind === 'lesson' ? (
                        <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
                      ) : item.kind === 'xp' || item.kind === 'mission' ? (
                        <Zap className="w-5 h-5 text-primary shrink-0" />
                      ) : (
                        <Award className="w-5 h-5 text-amber-600 shrink-0" />
                      )}
                      <p className="text-sm font-semibold text-ink truncate">{item.message}</p>
                    </div>
                    <span className="text-xs font-bold text-muted shrink-0">
                      {item.timestampLabel}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

      {/* Edit Profile Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Editar perfil"
      >
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-extrabold text-muted">Nome de apresentação</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-2xl bg-surface-subtle px-4 py-3 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {formErrors.displayName && (
              <span className="text-xs font-bold text-error">{formErrors.displayName}</span>
            )}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-extrabold text-muted">Nome de utilizador</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
              className="w-full rounded-2xl bg-surface-subtle px-4 py-3 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {formErrors.username && (
              <span className="text-xs font-bold text-error">{formErrors.username}</span>
            )}
          </label>
          <Button
            type="submit"
            variant="primary"
            fullWidth
            disabled={updateProfileMutation.isPending}
          >
            Guardar alterações
          </Button>
        </form>
      </Modal>

      {/* Avatar Picker Modal */}
      <Modal
        open={avatarOpen}
        onClose={() => setAvatarOpen(false)}
        title="Escolher avatar"
      >
        <div className="grid grid-cols-2 gap-3">
          {user.photoURL && (
            <button
              type="button"
              onClick={() => void handleSelectAvatar('google')}
              className={`rounded-2xl p-3 flex items-center gap-3 transition-all ${
                user.avatarKey === 'google'
                  ? 'bg-primary-soft ring-2 ring-primary'
                  : 'bg-surface-subtle hover:bg-border-hairline/70'
              }`}
            >
              <Avatar avatarKey="google" photoURL={user.photoURL} name="Google" size="md" />
              <span className="text-sm font-extrabold text-ink">Foto Google</span>
            </button>
          )}
          {AVATAR_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => void handleSelectAvatar(opt.key)}
              className={`rounded-2xl p-3 flex items-center gap-3 transition-all ${
                user.avatarKey === opt.key
                  ? 'bg-primary-soft ring-2 ring-primary'
                  : 'bg-surface-subtle hover:bg-border-hairline/70'
              }`}
            >
              <Avatar avatarKey={opt.key} name={opt.label} size="md" />
              <span className="text-sm font-extrabold text-ink">{opt.label}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
