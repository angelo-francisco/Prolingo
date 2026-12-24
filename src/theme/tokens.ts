/**
 * Centralized platform-independent design tokens.
 * Directly reusable when rebuilding presentation components in React Native (Expo).
 */
export const COLORS = {
  background: '#FFF9F5',
  surface: '#FFFFFF',
  surfaceSubtle: '#F7F1EC',
  surfaceButter: '#FFFBEB',
  primary: '#E85B20',
  primaryHover: '#D14C16',
  primaryDark: '#B63F10',
  primarySoft: '#FFEDE5',
  primarySoftInk: '#9C340B',
  ink: '#171923',
  muted: '#827B75',
  border: '#EBE3DC',
  success: '#15803D',
  successSoft: '#ECF8F0',
  error: '#B91C1C',
  errorSoft: '#FEF2F2',
  warning: '#B45309',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
} as const;

export const AVATAR_ASSETS = {
  owl: '/src/assets/images/avatar_inspector_1798067967077.jpg',
  lucas: '/src/assets/images/avatar_lucas_1798067966867.jpg',
  karenm: '/src/assets/images/avatar_karenm_1798067967345.jpg',
  morcela: '/src/assets/images/avatar_morcela_1798067967282.jpg',
} as const;

export const DIVISION_THEMES = {
  bronze: { bg: '#FEF3C7', text: '#92400E', label: 'Bronze' },
  prata: { bg: '#F1F5F9', text: '#475569', label: 'Prata' },
  ouro: { bg: '#FFFBEB', text: '#B45309', label: 'Ouro' },
  platina: { bg: '#E2E8F0', text: '#334155', label: 'Platina' },
  esmeralda: { bg: '#ECFDF5', text: '#15803D', label: 'Esmeralda' },
  diamante: { bg: '#E0F2FE', text: '#0369A1', label: 'Diamante' },
  mestre: { bg: '#F3E8FF', text: '#6B21A8', label: 'Mestre' },
  lenda: { bg: '#FFEDE5', text: '#C2410C', label: 'Lenda' },
} as const;
