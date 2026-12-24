import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Map, Trophy, Flag, User, Flame, Zap, Heart } from 'lucide-react';
import { PRIMARY_NAV_ITEMS, ROUTES, type PrimaryNavItem } from '@/src/types/navigation';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { useMissions, useUserStats } from '@/src/hooks/queries';
import { formatNumberPt } from '@/src/engine/levelEngine';
import { APP_CONFIG } from '@/src/config/env';

function NavIcon({ icon, className }: { icon: PrimaryNavItem['icon']; className?: string }) {
  switch (icon) {
    case 'map':
      return <Map className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'flag':
      return <Flag className={className} />;
    case 'user':
      return <User className={className} />;
  }
}

export function AppShell() {
  const { data: stats } = useUserStats();
  const { data: missionsData } = useMissions();
  const claimableCount =
    missionsData?.userMissions.filter((m) => m.status === 'claimable').length ?? 0;
  const { pathname } = useLocation();
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-ground text-ink flex">
      {/* Desktop Left Sidebar Rail */}
      <aside className="hidden lg:flex flex-col justify-between w-60 shrink-0 h-full overflow-y-auto px-5 py-7 border-r border-border-hairline bg-surface/65 backdrop-blur-sm">
        <div className="flex flex-col gap-8">
          <NavLink
            to={ROUTES.map}
            className="flex items-center gap-3 px-2 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <OwlMascot size="sm" />
            <span className="font-display text-2xl font-bold text-primary tracking-tight whitespace-nowrap shrink-0">
              {APP_CONFIG.appName}
            </span>
          </NavLink>

          <nav aria-label="Navegação principal" className="flex flex-col gap-1.5">
            {PRIMARY_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.key}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? 'bg-primary-soft text-primary'
                      : 'text-muted hover:text-ink hover:bg-surface-subtle'
                  }`
                }
              >
                <NavIcon icon={item.icon} className="w-5 h-5 shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.key === 'missions' && claimableCount > 0 && (
                  <span
                    aria-label={`${claimableCount} recompensas prontas`}
                    className="min-w-5 h-5 px-1.5 rounded-full bg-primary text-white text-[11px] font-extrabold tabular-nums flex items-center justify-center"
                  >
                    {claimableCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Quiet live summary at bottom of rail */}
        {stats && (
          <div className="bg-surface rounded-2xl shadow-soft p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs font-bold text-muted">
              <span>Nível {stats.level}</span>
              <span className="tabular-nums text-ink">{formatNumberPt(stats.totalXp)} XP</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1 text-primary tabular-nums">
                <Flame className="w-4 h-4 fill-primary" />
                {stats.streakDays}d
              </span>
              <span className="inline-flex items-center gap-1 text-warning tabular-nums">
                <Zap className="w-4 h-4 fill-amber-500 text-amber-500" />
                {stats.todayXp} hoje
              </span>
              <span className="inline-flex items-center gap-1 text-error tabular-nums">
                <Heart className="w-4 h-4 fill-error" />
                {stats.hearts}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area (independently scrollable on desktop) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-w-0 min-h-0 flex flex-col lg:h-full lg:overflow-y-auto"
      >
        <main className="flex-1 w-full pb-28 lg:pb-12">
          <Outlet />
        </main>
      </div>

      {/* Tablet / Mobile Floating Bottom Navigation Dock */}
      <nav
        aria-label="Navegação principal"
        className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-surface/95 backdrop-blur-md shadow-float rounded-full px-5 py-2.5 flex items-center gap-5 sm:gap-7"
      >
        {PRIMARY_NAV_ITEMS.map((item) => (
          <NavLink
            key={item.key}
            to={item.path}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isActive ? 'text-primary' : 'text-muted hover:text-ink'
              }`
            }
          >
            <span className="relative">
              <NavIcon icon={item.icon} className="w-5 h-5" />
              {item.key === 'missions' && claimableCount > 0 && (
                <span
                  aria-label={`${claimableCount} recompensas prontas`}
                  className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-primary text-white text-[10px] font-extrabold tabular-nums flex items-center justify-center"
                >
                  {claimableCount}
                </span>
              )}
            </span>
            <span className="text-[11px] font-extrabold">{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
