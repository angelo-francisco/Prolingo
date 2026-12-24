/**
 * Platform-independent storage interface.
 * Web uses localStorage; React Native (Expo) can swap in AsyncStorage or SecureStore.
 */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryStorage implements StorageAdapter {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

class WebLocalStorage implements StorageAdapter {
  getItem(key: string): string | null {
    try {
      return typeof globalThis.localStorage !== 'undefined'
        ? globalThis.localStorage.getItem(key)
        : null;
    } catch {
      return null;
    }
  }
  setItem(key: string, value: string): void {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }
  removeItem(key: string): void {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.removeItem(key);
      }
    } catch {
      // Ignore errors
    }
  }
}

let activeStorage: StorageAdapter =
  typeof globalThis.localStorage !== 'undefined' ? new WebLocalStorage() : new MemoryStorage();

export function setStorageAdapter(adapter: StorageAdapter): void {
  activeStorage = adapter;
}

export function getStorageAdapter(): StorageAdapter {
  return activeStorage;
}
