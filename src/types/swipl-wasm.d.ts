export interface SwiplQueryResult {
  done: boolean;
  error?: boolean;
  message?: string;
  value?: Record<string, unknown>;
}

export interface SwiplQuery {
  next(): SwiplQueryResult;
  once(): Record<string, unknown> | boolean;
  close?: () => void;
}

export interface SwiplFS {
  mkdir(path: string): void;
  stat(path: string): unknown;
  writeFile(path: string, data: string | Uint8Array): void;
  unlink(path: string): void;
  readdir(path: string): string[];
}

export interface SwiplInstance {
  FS: SwiplFS;
  prolog: {
    call(goal: string, opts?: { module?: string; async?: boolean }): unknown;
    query(goal: string, input?: Record<string, unknown>): SwiplQuery;
  };
}

export interface SwiplInitOptions {
  arguments?: string[];
  locateFile?: (path: string, scriptDirectory?: string) => string;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
}

export type SwiplFactory = (options?: SwiplInitOptions) => Promise<SwiplInstance>;

declare global {
  interface Window {
    SWIPL?: SwiplFactory;
  }
}

export {};
