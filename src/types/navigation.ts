/**
 * Platform-independent route definitions for web (React Router) and future React Native (Expo Router / React Navigation).
 */
export const ROUTES = {
  home: '/',
  trial: '/testar',
  loading: '/loading',
  login: '/entrar',
  register: '/registar',
  onboarding: '/onboarding',
  map: '/mapa',
  lesson: (lessonId: string) => `/licao/${lessonId}`,
  lessonPattern: '/licao/:lessonId',
  leagues: '/ligas',
  missions: '/missoes',
  profile: '/perfil',
  achievements: '/conquistas',
  settings: '/definicoes',
  admin: '/admin',
  editor: '/editor',
  workspace: '/codigo',
} as const;

export type PrimaryNavKey = 'map' | 'editor' | 'leagues' | 'missions' | 'profile';

export interface PrimaryNavItem {
  key: PrimaryNavKey;
  label: string;
  path: string;
  icon: 'map' | 'code' | 'trophy' | 'flag' | 'user';
}

export const PRIMARY_NAV_ITEMS: readonly PrimaryNavItem[] = [
  { key: 'map', label: 'Mapa', path: ROUTES.map, icon: 'map' },
  { key: 'editor', label: 'Editor', path: ROUTES.workspace, icon: 'code' },
  { key: 'leagues', label: 'Ranking', path: ROUTES.leagues, icon: 'trophy' },
  { key: 'missions', label: 'Missões', path: ROUTES.missions, icon: 'flag' },
  { key: 'profile', label: 'Perfil', path: ROUTES.profile, icon: 'user' },
] as const;
