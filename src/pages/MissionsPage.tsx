import { useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  CheckCircle2,
  Compass,
  Flame,
  Footprints,
  Gift,
  Network,
  Puzzle,
  Zap,
} from 'lucide-react';
import { useClaimMissionMutation, useMissions, useUserStats } from '@/src/hooks/queries';
import { useCountdown } from '@/src/hooks/useCountdown';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { ProgressBar } from '@/src/components/ui/ProgressBar';
import { Button } from '@/src/components/ui/Button';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { useUiStore } from '@/src/stores/uiStore';
import { formatNumberPt } from '@/src/engine/levelEngine';
import type { Mission, UserMission } from '@/src/types/domain';

function MissionIcon({ icon, className }: { icon: Mission['icon']; className?: string }) {
  switch (icon) {
    case 'footprint':
      return <Footprints className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'network':
      return <Network className={className} />;
    case 'puzzle':
      return <Puzzle className={className} />;
    case 'compass':
      return <Compass className={className} />;
  }
}

export function MissionsPage() {
  const { data, isLoading, isError, refetch } = useMissions();
  const { data: stats } = useUserStats();
  const claimMutation = useClaimMissionMutation();
  const showToast = useUiStore((s) => s.showToast);
  const triggerConfetti = useUiStore((s) => s.triggerConfetti);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);

  const resetTargetIso = useMemo(() => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return end.toISOString();
  }, []);
  const countdown = useCountdown(resetTargetIso);

  if (isLoading) return <LoadingState message="A carregar missões..." />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const statusMap = new Map<string, UserMission>(
    data.userMissions.map((um) => [um.missionId, um])
  );

  const daily = data.definitions.filter((m) => m.category === 'daily');
  const weekly = data.definitions.filter((m) => m.category === 'weekly');
  const special = data.definitions.filter((m) => m.category === 'special');

  const claimableMissions = data.definitions.filter(
    (m) => statusMap.get(m.id)?.status === 'claimable'
  );
  const claimableTotalXp = claimableMissions.reduce((acc, m) => acc + m.xpReward, 0);

  const claimedCount = data.userMissions.filter((m) => m.status === 'claimed').length;
  const totalMissions = data.definitions.length;
  const totalPossibleXp = data.definitions.reduce((acc, m) => acc + m.xpReward, 0);
  const rewardXpEarned = data.definitions.reduce((acc, m) => {
    const um = statusMap.get(m.id);
    return um?.status === 'claimed' ? acc + m.xpReward : acc;
  }, 0);

  async function handleClaim(missionId: string) {
    setClaimingId(missionId);
    try {
      const res = await claimMutation.mutateAsync(missionId);
      triggerConfetti();
      const extra: string[] = [];
      if (res.leveledUp) {
        extra.push(`Subiste para o Nível ${res.stats.level}!`);
      }
      if (res.newlyClaimableMissions && res.newlyClaimableMissions.length > 0) {
        extra.push(
          `Nova recompensa desbloqueada: ${res.newlyClaimableMissions
            .map((m) => m.title)
            .join(', ')}!`
        );
      }
      showToast(
        `Boa! +${res.xpAwarded} XP adicionados ao teu perfil.${
          extra.length ? ` ${extra.join(' ')}` : ''
        }`,
        'success',
        true
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao recolher recompensa.', 'error');
    } finally {
      setClaimingId(null);
    }
  }

  async function handleClaimAll() {
    if (claimableMissions.length === 0) return;
    setClaimingAll(true);
    let totalAwarded = 0;
    let leveledUp = false;
    let lastLevel = stats?.level ?? 1;
    try {
      for (const m of claimableMissions) {
        const res = await claimMutation.mutateAsync(m.id);
        totalAwarded += res.xpAwarded;
        if (res.leveledUp) {
          leveledUp = true;
          lastLevel = res.stats.level;
        }
      }
      triggerConfetti();
      showToast(
        `Incrível! +${formatNumberPt(totalAwarded)} XP recolhidos.${
          leveledUp ? ` Subiste para o Nível ${lastLevel}!` : ''
        }`,
        'success',
        true
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao recolher algumas recompensas.',
        'error'
      );
    } finally {
      setClaimingAll(false);
    }
  }

  function renderMissionRow(mission: Mission) {
    const um = statusMap.get(mission.id) ?? {
      missionId: mission.id,
      progress: 0,
      status: 'not_started' as const,
    };

    const isClaimed = um.status === 'claimed';
    const isClaimable = um.status === 'claimable';
    const isRowClaiming = claimingId === mission.id;

    return (
      <div
        key={mission.id}
        className={`p-5 flex items-center gap-4 transition-colors ${
          isClaimable ? 'bg-surface-butter/35' : ''
        }`}
      >
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
            isClaimed
              ? 'bg-success-soft text-success'
              : isClaimable
              ? 'bg-surface-butter text-amber-600 animate-celebrate-pop'
              : um.status === 'not_started'
              ? 'bg-surface-subtle text-muted'
              : 'bg-primary-soft text-primary'
          }`}
        >
          {isClaimed ? (
            <CheckCircle2 className="w-5 h-5" />
          ) : (
            <MissionIcon icon={mission.icon} className="w-5 h-5" />
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-extrabold text-ink truncate">{mission.title}</span>
              {mission.badgeLabel && (
                <span className="text-[10px] font-extrabold text-butter-ink bg-surface-butter px-2 py-0.5 rounded-full shrink-0">
                  {mission.badgeLabel}
                </span>
              )}
            </div>
            <span
              className={`text-xs font-extrabold tabular-nums shrink-0 ${
                isClaimed ? 'text-muted' : 'text-primary'
              }`}
            >
              +{mission.xpReward} XP
            </span>
          </div>

          <p className="text-xs text-muted">
            {mission.description}
          </p>

          {(um.status === 'in_progress' || um.status === 'not_started') && (
            <div className="flex items-center gap-3 pt-1">
              <div className="flex-1">
                <ProgressBar
                  value={um.progress}
                  max={mission.target}
                  ariaLabel={mission.title}
                />
              </div>
              <span className="text-xs font-bold text-muted tabular-nums shrink-0">
                {formatNumberPt(um.progress)}/{formatNumberPt(mission.target)}
              </span>
            </div>
          )}

          {isClaimed && (
            <span className="text-xs font-bold text-success tabular-nums">
              {formatNumberPt(mission.target)}/{formatNumberPt(mission.target)} · Concluída e recolhida
            </span>
          )}

          {isClaimable && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs font-extrabold text-[#C2410C] tabular-nums">
                {formatNumberPt(mission.target)}/{formatNumberPt(mission.target)} · Recompensa pronta!
              </span>
              <Button
                variant="primary"
                size="sm"
                disabled={claimingAll || isRowClaiming}
                onClick={() => void handleClaim(mission.id)}
              >
                {isRowClaiming ? 'A recolher...' : `Recolher +${mission.xpReward} XP`}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-7">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <OwlMascot size="sm" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-ink">Missões</h1>
            <p className="text-xs sm:text-sm text-muted">
              Pequenos desafios. Recompensas reais em XP.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs font-extrabold tabular-nums">
          <div className="bg-surface shadow-soft rounded-full px-3.5 py-2 flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-primary fill-primary" />
            <span>{formatNumberPt(stats?.totalXp ?? 0)} XP</span>
          </div>
          <div className="bg-surface shadow-soft rounded-full px-3.5 py-2 flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-amber-600 fill-amber-500" />
            <span>{stats?.streakDays ?? 0}d</span>
          </div>
        </div>
      </header>

      {/* Ready-to-Claim Banner */}
      {claimableMissions.length > 0 && (
        <section className="bg-surface-butter rounded-3xl shadow-soft px-5 py-4 flex flex-wrap items-center justify-between gap-4 animate-celebrate-pop">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-butter-ink">
                {claimableMissions.length === 1
                  ? 'Tens 1 recompensa pronta para recolher!'
                  : `Tens ${claimableMissions.length} recompensas prontas para recolher!`}
              </p>
              <p className="text-xs font-semibold text-butter-ink/80 tabular-nums">
                +{formatNumberPt(claimableTotalXp)} XP disponíveis agora.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={claimingAll || claimMutation.isPending}
            onClick={() => void handleClaimAll()}
          >
            {claimingAll
              ? 'A recolher...'
              : claimableMissions.length === 1
              ? `Recolher +${claimableTotalXp} XP`
              : `Recolher todas (+${formatNumberPt(claimableTotalXp)} XP)`}
          </Button>
        </section>
      )}

      {/* Daily Missions */}
      <section aria-labelledby="daily-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5">
            <h2 id="daily-heading" className="font-display text-xl font-semibold text-ink">
              Missões diárias
            </h2>
          </div>
          <span className="text-xs font-bold text-muted tabular-nums">
            Novas em {countdown}
          </span>
        </div>

        <div className="bg-surface rounded-3xl shadow-soft divide-y divide-border-hairline overflow-hidden">
          {daily.map(renderMissionRow)}
        </div>
      </section>

      {/* Weekly Missions */}
      <section aria-labelledby="weekly-heading" className="flex flex-col gap-3">
        <h2 id="weekly-heading" className="font-display text-xl font-semibold text-ink px-1">
          Desafios semanais
        </h2>
        <div className="bg-surface rounded-3xl shadow-soft divide-y divide-border-hairline overflow-hidden">
          {weekly.map(renderMissionRow)}
        </div>
      </section>

      {/* Special Missions */}
      <section aria-labelledby="special-heading" className="flex flex-col gap-3">
        <h2 id="special-heading" className="font-display text-xl font-semibold text-ink px-1">
          Desafios especiais
        </h2>
        <div className="bg-surface rounded-3xl shadow-soft divide-y divide-border-hairline overflow-hidden">
          {special.map(renderMissionRow)}
        </div>
      </section>

      {/* Real Rewards Summary */}
      <section className="bg-surface rounded-3xl shadow-soft p-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              Resumo de recompensas
            </p>
            <p className="font-display text-xl font-bold text-ink tabular-nums">
              {formatNumberPt(rewardXpEarned)} XP recolhidos · {claimedCount}/{totalMissions} missões
            </p>
          </div>
          <span className="text-xs font-extrabold text-primary tabular-nums shrink-0">
            Total: {formatNumberPt(totalPossibleXp)} XP
          </span>
        </div>
        <ProgressBar
          value={rewardXpEarned}
          max={Math.max(1, totalPossibleXp)}
          height="md"
          ariaLabel="Progresso real de recompensas recolhidas"
        />
      </section>
    </div>
  );
}
