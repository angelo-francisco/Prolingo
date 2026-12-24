/**
 * Platform-independent environment configuration.
 * On React Native / Expo, swap import.meta.env reads for expo-constants.
 */
export type DataSourceMode = 'api' | 'firebase' | 'mock' | 'http';

const rawMode = import.meta.env.VITE_DATA_SOURCE;

export const APP_CONFIG = {
  appName: 'Prolingo',
  tagline: 'Aprende. Evolui. Conquista.',
  dataSource: (
    rawMode === 'http'
      ? 'http'
      : rawMode === 'mock'
      ? 'mock'
      : rawMode === 'firebase'
      ? 'firebase'
      : 'api'
  ) as DataSourceMode,
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8000/api/v1',
  requestTimeoutMs: 12_000,
} as const;
