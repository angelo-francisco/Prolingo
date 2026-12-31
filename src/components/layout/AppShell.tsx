import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  ChevronUp,
  Code2,
  Flag,
  Map,
  Settings,
  ShieldCheck,
  Trophy,
  User,
} from 'lucide-react';
import { PRIMARY_NAV_ITEMS, ROUTES, type PrimaryNavItem } from '@/src/types/navigation';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { Avatar } from '@/src/components/ui/Avatar';
import { DropdownPanel } from '@/src/components/ui/Motion';
import { useMissions, useUserProfile } from '@/src/hooks/queries';
import { APP_CONFIG } from '@/src/config/env';
import { useAuthStore } from '@/src/stores/authStore';

function NavIcon({ icon, className }: { icon: PrimaryNavItem['icon']; className?: string }) {
  switch (icon) {
    case 'map':
      return <Map className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'flag':
      return <Flag className={className} />;
    case 'user':
      return <User className={className} />;
  }
}

const DESKTOP_MAIN_NAV_ITEMS = PRIMARY_NAV_ITEMS.filter((item) => item.key !== 'profile');

export interface AppShellProps {
  /** Enable shell dropdown and chevron transitions. Defaults to true. */
  animated?: boolean;
}

export function AppShell({ animated = true }: AppShellProps) {
  const { data: profile } = useUserProfile();
  const { data: missionsData } = useMissions();
  const firebaseUser = useAuthStore((s) => s.firebaseUser);
  const isAdminEmail =
    firebaseUser?.email?.toLowerCase() === 'ics20080729@gmail.com';
  const claimableCount =
    missionsData?.userMissions.filter((m) => m.status === 'claimable').length ?? 0;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const isProfileAreaActive =
    pathname === ROUTES.profile ||
    pathname === ROUTES.settings ||
    pathname === ROUTES.achievements;

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
    setProfileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-ground text-ink flex">
      {/* Desktop Left Sidebar Rail */}
      <aside className="hidden lg:flex flex-col justify-between w-60 shrink-0 h-full px-5 py-7 border-r border-border-hairline bg-surface/65 backdrop-blur-sm">
        <div className="flex flex-col gap-8 min-h-0 flex-1 overflow-y-auto">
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
            {DESKTOP_MAIN_NAV_ITEMS.map((item) => (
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

            {isAdminEmail && (
              <NavLink
                to={ROUTES.admin}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? 'bg-primary-soft text-primary'
                      : 'text-muted hover:text-ink hover:bg-surface-subtle'
                  }`
                }
              >
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span className="flex-1">Admin</span>
              </NavLink>
            )}
          </nav>
        </div>

        {/* Bottom Perfil menu with upward animated dropdown */}
        <div ref={profileMenuRef} className="relative pt-4 shrink-0">
          <DropdownPanel
            open={profileMenuOpen}
            placement="top"
            animated={animated}
            aria-label="Opções de perfil"
            className="left-0 right-0"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuOpen(false);
                navigate(ROUTES.profile);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-left ${animated ? 'transition-all duration-150 hover:translate-x-0.5' : ''} ${
                pathname === ROUTES.profile
                  ? 'bg-primary-soft text-primary'
                  : 'text-ink hover:bg-surface-subtle'
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span>Ver perfil</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuOpen(false);
                navigate(ROUTES.achievements);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-left ${animated ? 'transition-all duration-150 hover:translate-x-0.5' : ''} ${
                pathname === ROUTES.achievements
                  ? 'bg-primary-soft text-primary'
                  : 'text-ink hover:bg-surface-subtle'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span>Conquistas</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuOpen(false);
                navigate(ROUTES.settings);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-left ${animated ? 'transition-all duration-150 hover:translate-x-0.5' : ''} ${
                pathname === ROUTES.settings
                  ? 'bg-primary-soft text-primary'
                  : 'text-ink hover:bg-surface-subtle'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Configurações</span>
            </button>
          </DropdownPanel>

          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
            onClick={() => setProfileMenuOpen((open) => !open)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isProfileAreaActive || profileMenuOpen
                ? 'bg-primary-soft text-primary'
                : 'bg-surface shadow-soft text-ink hover:bg-surface-subtle'
            }`}
          >
            {profile ? (
              <Avatar
                avatarKey={profile.avatarKey}
                photoURL={profile.photoURL}
                name={profile.displayName}
                size="sm"
              />
            ) : (
              <span className="w-9 h-9 rounded-full bg-surface-subtle text-muted flex items-center justify-center shrink-0">
                <User className="w-4.5 h-4.5" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold truncate leading-tight">
                {profile?.displayName ?? 'Perfil'}
              </p>
              <p
                className={`text-xs font-medium truncate leading-tight ${
                  isProfileAreaActive || profileMenuOpen ? 'text-primary/80' : 'text-muted'
                }`}
              >
                {profile
                  ? profile.username.startsWith('@')
                    ? profile.username
                    : `@${profile.username}`
                  : 'Ver conta'}
              </p>
            </div>
            <ChevronUp
              className={`w-4 h-4 shrink-0 transition-transform ${
                profileMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </aside>

      {/* Main Content Area (independently scrollable on desktop) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-w-0 min-h-0 flex flex-col lg:h-full lg:overflow-y-auto"
      >
        <main
          className={`flex-1 w-full ${
            pathname === ROUTES.workspace ? 'pb-24 lg:pb-0' : 'pb-28 lg:pb-12'
          }`}
        >
          <Outlet />
        </main>
      </div>

      {/* Tablet / Mobile Floating Bottom Navigation Dock */}
      <nav
        aria-label="Navegação principal"
        className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] bg-surface/95 backdrop-blur-md shadow-float rounded-full px-3 sm:px-5 py-2.5 flex items-center gap-2 sm:gap-5"
      >
        {PRIMARY_NAV_ITEMS.map((item) => (
          <NavLink
            key={item.key}
            to={item.path}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-2 sm:px-2.5 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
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
