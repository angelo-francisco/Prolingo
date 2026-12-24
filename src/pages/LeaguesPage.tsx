import { useState } from 'react';
import { Crown, Flame, Trophy, Users, Zap } from 'lucide-react';
import { useGlobalLeaderboard } from '@/src/hooks/queries';
import { Avatar } from '@/src/components/ui/Avatar';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { formatNumberPt } from '@/src/engine/levelEngine';
import type { GlobalLeaderboardEntry, RankingMetric } from '@/src/types/domain';

function formatStreak(days: number): string {
  return days === 1 ? '1 dia' : `${formatNumberPt(days)} dias`;
}

function formatPrimaryMetric(entry: GlobalLeaderboardEntry, sortBy: RankingMetric): string {
  return sortBy === 'streak'
    ? formatStreak(entry.streakDays)
    : `${formatNumberPt(entry.totalXp)} XP`;
}

export function LeaguesPage() {
  const [sortBy, setSortBy] = useState<RankingMetric>('xp');
  const { data, isLoading, isError, refetch } = useGlobalLeaderboard(sortBy);

  if (isLoading) return <LoadingState message="A carregar ranking global..." />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const { entries, totalUsers, currentUserEntry } = data;
  const podium = entries.slice(0, 3);
  const orderedPodium: GlobalLeaderboardEntry[] =
    podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-7">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <OwlMascot size="sm" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-ink">Ranking Global</h1>
            <p className="text-xs sm:text-sm text-muted">
              Classificação real de todos os estudantes por XP ou ofensiva.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs font-extrabold tabular-nums">
          <div className="bg-surface shadow-soft rounded-full px-3 py-1.5 flex items-center gap-1.5 text-primary">
            <Trophy className="w-3.5 h-3.5" />
            <span>#{currentUserEntry?.position ?? '-'}</span>
          </div>
          <div className="bg-surface shadow-soft rounded-full px-3 py-1.5 flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-primary fill-primary" />
            <span>{formatNumberPt(currentUserEntry?.totalXp ?? 0)} XP</span>
          </div>
          <div className="bg-surface shadow-soft rounded-full px-3 py-1.5 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
            <span>{currentUserEntry?.streakDays ?? 0}d</span>
          </div>
        </div>
      </header>

      {/* Filter & Personal Position Summary */}
      <section className="bg-surface rounded-3xl shadow-soft p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {totalUsers === 1
              ? '1 estudante no ranking'
              : `${formatNumberPt(totalUsers)} estudantes no ranking`}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-semibold text-ink tabular-nums">
            {currentUserEntry
              ? `Estás na posição #${currentUserEntry.position} ${
                  sortBy === 'streak' ? 'em ofensiva' : 'em XP total'
                }.`
              : 'Classificação global em tempo real.'}
          </h2>
          <p className="text-xs font-semibold text-muted">
            Sem divisões — todos competem na mesma tabela global.
          </p>
        </div>

        {/* Segmented Metric Filter */}
        <div
          role="tablist"
          aria-label="Filtrar ranking por métrica"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle self-start sm:self-center shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sortBy === 'xp'}
            onClick={() => setSortBy('xp')}
            className={`px-4 py-2 rounded-full text-xs font-extrabold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              sortBy === 'xp'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Zap className={`w-3.5 h-3.5 ${sortBy === 'xp' ? 'fill-primary' : ''}`} />
            XP Total
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sortBy === 'streak'}
            onClick={() => setSortBy('streak')}
            className={`px-4 py-2 rounded-full text-xs font-extrabold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              sortBy === 'streak'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Flame className={`w-3.5 h-3.5 ${sortBy === 'streak' ? 'fill-primary' : ''}`} />
            Ofensiva
          </button>
        </div>
      </section>

      {/* Adaptive Podium for Real Top 1–3 Users */}
      {orderedPodium.length > 0 && (
        <section
          aria-label="Pódio global"
          className={`bg-surface rounded-3xl shadow-soft px-4 pt-6 pb-5 grid gap-3 items-end ${
            orderedPodium.length === 1
              ? 'grid-cols-1 max-w-xs mx-auto w-full'
              : orderedPodium.length === 2
              ? 'grid-cols-2'
              : 'grid-cols-3'
          }`}
        >
          {orderedPodium.map((entry) => {
            const isFirst = entry.position === 1;
            const isSecond = entry.position === 2;
            return (
              <div
                key={entry.userId}
                className="flex flex-col items-center text-center gap-2 animate-celebrate-pop"
              >
                <span
                  className={`inline-flex items-center gap-1 text-xs font-extrabold tabular-nums ${
                    isFirst
                      ? 'text-amber-600'
                      : isSecond
                      ? 'text-muted'
                      : 'text-primary'
                  }`}
                >
                  {isFirst && <Crown className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />}
                  #{entry.position}
                </span>

                <div
                  className={`rounded-full p-0.5 transition-transform duration-200 hover:scale-105 ${
                    isFirst
                      ? 'ring-2 ring-amber-400'
                      : isSecond
                      ? 'ring-2 ring-border-hairline'
                      : 'ring-2 ring-primary/50'
                  }`}
                >
                  <Avatar
                    avatarKey={entry.avatarKey}
                    photoURL={entry.photoURL}
                    name={entry.displayName}
                    size={isFirst ? 'lg' : 'md'}
                  />
                </div>

                <div className="max-w-full px-1">
                  <p className="text-xs font-extrabold text-ink truncate">
                    {entry.displayName}
                    {entry.isCurrentUser ? ' (Tu)' : ''}
                  </p>
                  <p className="text-[11px] font-semibold text-muted truncate">
                    {entry.username}
                  </p>
                </div>

                <div
                  className={`w-full rounded-2xl flex flex-col items-center justify-center font-extrabold text-xs tabular-nums px-2 ${
                    isFirst
                      ? 'h-16 bg-surface-butter text-butter-ink'
                      : isSecond
                      ? 'h-12 bg-surface-subtle text-ink'
                      : 'h-10 bg-primary-soft text-primary-soft-ink'
                  }`}
                >
                  <span>{formatPrimaryMetric(entry, sortBy)}</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Full Real Ranking List */}
      <section aria-label="Classificação completa" className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-xl font-semibold text-ink">Classificação</h2>
          <span className="text-xs font-bold text-muted">
            Ordenado por {sortBy === 'streak' ? 'dias de ofensiva' : 'XP total'}
          </span>
        </div>

        <div className="bg-surface rounded-3xl shadow-soft overflow-hidden divide-y divide-border-hairline">
          {entries.map((entry) => (
            <div
              key={entry.userId}
              className={`px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                entry.isCurrentUser ? 'bg-primary-soft' : 'hover:bg-surface-subtle/50'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-7 text-center text-sm font-extrabold tabular-nums shrink-0 ${
                    entry.position === 1
                      ? 'text-amber-600'
                      : entry.position === 3 || entry.isCurrentUser
                      ? 'text-primary'
                      : 'text-muted'
                  }`}
                >
                  #{entry.position}
                </span>

                <Avatar
                  avatarKey={entry.avatarKey}
                  photoURL={entry.photoURL}
                  name={entry.displayName}
                  size="sm"
                />

                <div className="min-w-0">
                  <p
                    className={`text-sm truncate ${
                      entry.isCurrentUser
                        ? 'font-extrabold text-primary-soft-ink'
                        : 'font-semibold text-ink'
                    }`}
                  >
                    {entry.displayName}
                    {entry.isCurrentUser ? ' (Tu)' : ''}
                  </p>
                  <p className="text-xs font-medium text-muted truncate">{entry.username}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 tabular-nums">
                <span
                  className={`text-xs font-bold hidden sm:inline-flex items-center gap-1 ${
                    sortBy === 'streak' ? 'text-primary' : 'text-muted'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  {formatStreak(entry.streakDays)}
                </span>
                <span
                  className={`text-sm font-extrabold inline-flex items-center gap-1 ${
                    entry.isCurrentUser
                      ? 'text-primary'
                      : sortBy === 'xp'
                      ? 'text-ink'
                      : 'text-muted'
                  }`}
                >
                  {sortBy === 'streak' ? (
                    <>
                      <Flame className="w-4 h-4 text-primary fill-primary sm:hidden" />
                      <span className="sm:hidden">{formatStreak(entry.streakDays)}</span>
                      <span className="hidden sm:inline">
                        {formatNumberPt(entry.totalXp)} XP
                      </span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5 text-primary fill-primary" />
                      {formatNumberPt(entry.totalXp)} XP
                    </>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Welcoming notice when the user is the first real learner */}
      {totalUsers === 1 && (
        <section className="bg-surface rounded-3xl shadow-soft p-6 flex items-center gap-4">
          <OwlMascot size="sm" />
          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            És o primeiro estudante registado no ranking global! Assim que outros utilizadores
            entrarem com o Google e completarem lições, aparecerão automaticamente aqui.
          </p>
        </section>
      )}
    </div>
  );
}
