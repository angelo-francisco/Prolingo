import { useState } from 'react';
import { Flame, Trophy, Zap } from 'lucide-react';
import { useGlobalLeaderboard } from '@/src/hooks/queries';
import { Avatar } from '@/src/components/ui/Avatar';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { ErrorState, LoadingState } from '@/src/components/ui/States';
import { formatNumberPt } from '@/src/engine/levelEngine';
import type { RankingMetric } from '@/src/types/domain';

function formatStreak(days: number): string {
  return days === 1 ? '1 dia' : `${formatNumberPt(days)} dias`;
}

export function LeaguesPage() {
  const [sortBy, setSortBy] = useState<RankingMetric>('xp');
  const { data, isLoading, isError, refetch } = useGlobalLeaderboard(sortBy);

  if (isLoading) return <LoadingState message="A carregar ranking global..." />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const { entries, currentUserEntry } = data;

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-20 flex flex-col gap-6">
      {/* Header */}
      <header className="flex items-center gap-3 min-w-0">
        <OwlMascot size="sm" />
        <h1 className="font-display text-2xl font-bold text-ink">Ranking Global</h1>
      </header>

      {/* Stats pills + right-aligned metric filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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

        {/* Segmented Metric Filter */}
        <div
          role="tablist"
          aria-label="Filtrar ranking por métrica"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle shrink-0 ml-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sortBy === 'xp'}
            onClick={() => setSortBy('xp')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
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
            className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              sortBy === 'streak'
                ? 'bg-surface text-primary shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Flame className={`w-3.5 h-3.5 ${sortBy === 'streak' ? 'fill-primary' : ''}`} />
            Ofensiva
          </button>
        </div>
      </div>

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
    </div>
  );
}
