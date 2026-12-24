import { APP_CONFIG } from '@/src/config/env';
import type { AppRepositories } from './interfaces';
import { createApiRepositories } from './apiRepositories';
import { createFirebaseRepositories } from './firebaseRepositories';
import { createMockRepositories } from './mockRepositories';
import { createHttpRepositories } from './httpRepositories';

export const repositories: AppRepositories =
  APP_CONFIG.dataSource === 'http'
    ? createHttpRepositories()
    : APP_CONFIG.dataSource === 'mock'
    ? createMockRepositories()
    : APP_CONFIG.dataSource === 'firebase'
    ? createFirebaseRepositories()
    : createApiRepositories();
