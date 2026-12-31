import type { SwiplInstance, SwiplQuery } from '@/src/types/swipl-wasm';
import {
  DEFAULT_COMPILER_SETTINGS,
  buildSwiplFlagDirectives,
  checkQueryPermission,
  type CompilerSettings,
} from './compilerSettings';
import { normalizePrologQuery, toVirtualPrologPath } from './workspaceModel';

export interface PrologSourceFile {
  id: string;
  name: string;
  content: string;
}

export interface ConsultResult {
  ok: boolean;
  consultedFiles: string[];
  stdout: string[];
  stderr: string[];
  error?: string;
}

export type QueryOutcomeStatus = 'solution' | 'true' | 'false' | 'error';

export interface QueryStepResult {
  status: QueryOutcomeStatus;
  bindingsText?: string;
  hasMore: boolean;
  stdout: string[];
  stderr: string[];
  error?: string;
  durationMs?: number;
}

const SWIPL_SCRIPT_URL = '/swipl/swipl-web.js';
const SWIPL_ASSET_PREFIX = '/swipl/';
const WORKSPACE_DIR = '/workspace';

let scriptLoadPromise: Promise<void> | null = null;

function loadSwiplScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('O SWI-Prolog WebAssembly requer um navegador.'));
  }
  if (typeof window.SWIPL === 'function') {
    return Promise.resolve();
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SWIPL_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromise = null;
          reject(new Error('Não foi possível carregar o script do SWI-Prolog WebAssembly.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = SWIPL_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Não foi possível descarregar o motor SWI-Prolog WebAssembly.'));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * Formats any JS value returned by swipl-wasm back into readable Prolog syntax.
 */
export function formatPrologTerm(value: unknown, depth = 0): string {
  if (depth > 20) return '...';
  if (value === null || value === undefined) return '_';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (typeof value === 'string') return value;

  if (Array.isArray(value)) {
    return `[${value.map((item) => formatPrologTerm(item, depth + 1)).join(', ')}]`;
  }

  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    // SWI-Prolog compound terms: { $t: 't', [functor]: argsArray }
    if (rec.$t === 't') {
      const functorKey = Object.keys(rec).find((k) => k !== '$t');
      if (functorKey) {
        const args = rec[functorKey];
        if (Array.isArray(args)) {
          if (args.length === 0) return functorKey;
          return `${functorKey}(${args.map((a) => formatPrologTerm(a, depth + 1)).join(', ')})`;
        }
        return `${functorKey}(${formatPrologTerm(args, depth + 1)})`;
      }
    }
    // Rational / special tagged values or plain dicts
    if (rec.$t === 's' && typeof rec.v === 'string') {
      return `"${rec.v}"`;
    }
    if (rec.$t === 'v') {
      return String(rec.v ?? '_');
    }
    const entries = Object.entries(rec).filter(([k]) => !k.startsWith('$'));
    if (entries.length === 0) return String(value);
    return `{${entries.map(([k, v]) => `${k}: ${formatPrologTerm(v, depth + 1)}`).join(', ')}}`;
  }

  return String(value);
}

export function formatBindingsObject(bindings: Record<string, unknown> | undefined): string {
  if (!bindings) return '';
  const entries = Object.entries(bindings).filter(([key]) => !key.startsWith('$'));
  if (entries.length === 0) return '';
  return entries.map(([name, val]) => `${name} = ${formatPrologTerm(val)}`).join(',\n');
}

function escapePrologSingleQuoted(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export class SwiplBrowserEngine {
  private instance: SwiplInstance | null = null;
  private initPromise: Promise<SwiplInstance> | null = null;
  private activeQuery: SwiplQuery | null = null;
  private stdoutBuffer: string[] = [];
  private stderrBuffer: string[] = [];
  private mountedPaths = new Set<string>();
  private localMountedPaths = new Set<string>();
  private activeSettings: CompilerSettings = { ...DEFAULT_COMPILER_SETTINGS };

  public isReady(): boolean {
    return this.instance !== null;
  }

  public hasActiveQuery(): boolean {
    return this.activeQuery !== null;
  }

  public getSettings(): CompilerSettings {
    return this.activeSettings;
  }

  private applyDirectivesSync(swipl: SwiplInstance, settings: CompilerSettings): void {
    const directives = buildSwiplFlagDirectives(settings);
    for (const directive of directives) {
      try {
        const q = swipl.prolog.query(`${directive}.`);
        q.next();
        q.close?.();
      } catch {
        // Ignore individual flags unsupported by this WASM build
      }
    }
  }

  public async applySettings(settings: CompilerSettings): Promise<void> {
    this.activeSettings = { ...settings };
    if (!this.instance) return;
    this.applyDirectivesSync(this.instance, this.activeSettings);
  }

  private flushOutput() {
    const stdout = this.stdoutBuffer.slice();
    const stderr = this.stderrBuffer.slice();
    this.stdoutBuffer = [];
    this.stderrBuffer = [];
    return { stdout, stderr };
  }

  public async ensureReady(): Promise<SwiplInstance> {
    if (this.instance) return this.instance;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      await loadSwiplScript();
      if (typeof window.SWIPL !== 'function') {
        throw new Error('O módulo SWI-Prolog não inicializou corretamente.');
      }
      const mod = await window.SWIPL({
        arguments: ['-q'],
        locateFile: (fileName: string) => `${SWIPL_ASSET_PREFIX}${fileName}`,
        print: (text: string) => {
          if (text !== undefined && text !== null) {
            this.stdoutBuffer.push(String(text));
          }
        },
        printErr: (text: string) => {
          if (text !== undefined && text !== null) {
            this.stderrBuffer.push(String(text));
          }
        },
      });
      try {
        mod.FS.mkdir(WORKSPACE_DIR);
      } catch {
        // Directory already exists
      }
      this.applyDirectivesSync(mod, this.activeSettings);
      this.instance = mod;
      return mod;
    })().catch((err) => {
      this.initPromise = null;
      throw err;
    });

    return this.initPromise;
  }

  public closeActiveQuery(): void {
    if (!this.activeQuery) return;
    try {
      this.activeQuery.close?.();
    } catch {
      // Ignore close errors
    }
    this.activeQuery = null;
  }

  public async reset(): Promise<void> {
    this.closeActiveQuery();
    this.instance = null;
    this.initPromise = null;
    this.mountedPaths.clear();
    this.localMountedPaths.clear();
    this.flushOutput();
    await this.ensureReady();
  }

  public async consultLocalFile(fileName: string, content: string): Promise<ConsultResult> {
    if (!this.activeSettings.allowLocalFileLoad) {
      return {
        ok: false,
        consultedFiles: [],
        stdout: [],
        stderr: [],
        error:
          'Permissão necessária: ativa "Carregar ficheiros locais" nas configurações do console.',
      };
    }

    const swipl = await this.ensureReady();
    this.closeActiveQuery();
    this.flushOutput();
    this.applyDirectivesSync(swipl, this.activeSettings);

    const vPath = toVirtualPrologPath('local', fileName);
    try {
      swipl.FS.writeFile(vPath, content);
      this.localMountedPaths.add(vPath);
      const q = swipl.prolog.query(`consult('${escapePrologSingleQuoted(vPath)}').`);
      const res = q.next();
      try {
        q.close?.();
      } catch {
        // Ignore
      }
      const { stdout, stderr } = this.flushOutput();
      if (res.error) {
        return {
          ok: false,
          consultedFiles: [],
          stdout,
          stderr,
          error: `${fileName}: ${res.message ?? 'erro de sintaxe ou carregamento.'}`,
        };
      }
      return {
        ok: true,
        consultedFiles: [fileName],
        stdout,
        stderr,
      };
    } catch (err) {
      const { stdout, stderr } = this.flushOutput();
      return {
        ok: false,
        consultedFiles: [],
        stdout,
        stderr,
        error: `${fileName}: ${err instanceof Error ? err.message : 'erro ao carregar ficheiro local.'}`,
      };
    }
  }

  public async consultFiles(files: PrologSourceFile[]): Promise<ConsultResult> {
    const swipl = await this.ensureReady();
    this.closeActiveQuery();
    this.flushOutput();
    this.applyDirectivesSync(swipl, this.activeSettings);

    if (files.length === 0) {
      return {
        ok: false,
        consultedFiles: [],
        stdout: [],
        stderr: [],
        error: 'Não há ficheiros para consultar.',
      };
    }

    // Remove previously mounted files so deleted/renamed predicates don't linger unexpectedly.
    for (const oldPath of this.mountedPaths) {
      try {
        swipl.FS.unlink(oldPath);
      } catch {
        // Ignore if already removed
      }
    }
    this.mountedPaths.clear();

    const consultedFiles: string[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const vPath = toVirtualPrologPath(file.id, file.name);
      try {
        swipl.FS.writeFile(vPath, file.content);
        this.mountedPaths.add(vPath);
        const goal = `consult('${escapePrologSingleQuoted(vPath)}').`;
        const q = swipl.prolog.query(goal);
        const res = q.next();
        try {
          q.close?.();
        } catch {
          // Ignore
        }
        if (res.error) {
          errors.push(`${file.name}: ${res.message ?? 'erro de sintaxe ou carregamento.'}`);
        } else {
          consultedFiles.push(file.name);
        }
      } catch (err) {
        errors.push(
          `${file.name}: ${err instanceof Error ? err.message : 'erro ao consultar ficheiro.'}`
        );
      }
    }

    const { stdout, stderr } = this.flushOutput();
    const ok = errors.length === 0;
    return {
      ok,
      consultedFiles,
      stdout,
      stderr,
      error: ok ? undefined : errors.join('\n'),
    };
  }

  public async runQuery(rawQuery: string): Promise<QueryStepResult> {
    const normalized = normalizePrologQuery(rawQuery);
    if (!normalized.ok) {
      return {
        status: 'error',
        hasMore: false,
        stdout: [],
        stderr: [],
        error: normalized.error,
      };
    }

    const permission = checkQueryPermission(normalized.goal, this.activeSettings);
    if (!permission.allowed) {
      return {
        status: 'error',
        hasMore: false,
        stdout: [],
        stderr: [],
        error: permission.message,
      };
    }

    const swipl = await this.ensureReady();
    this.closeActiveQuery();
    this.flushOutput();
    this.applyDirectivesSync(swipl, this.activeSettings);

    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const q = swipl.prolog.query(normalized.goal);
      this.activeQuery = q;
      const step = this.consumeNext();
      const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return { ...step, durationMs: Math.max(0, finishedAt - startedAt) };
    } catch (err) {
      this.closeActiveQuery();
      const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const { stdout, stderr } = this.flushOutput();
      return {
        status: 'error',
        hasMore: false,
        stdout,
        stderr,
        error: err instanceof Error ? err.message : 'Erro ao executar a consulta.',
        durationMs: Math.max(0, finishedAt - startedAt),
      };
    }
  }

  public nextSolution(): QueryStepResult {
    if (!this.activeQuery) {
      return {
        status: 'false',
        hasMore: false,
        stdout: [],
        stderr: [],
      };
    }
    this.flushOutput();
    return this.consumeNext();
  }

  private consumeNext(): QueryStepResult {
    const q = this.activeQuery;
    if (!q) {
      return { status: 'false', hasMore: false, stdout: [], stderr: [] };
    }
    try {
      const res = q.next();
      const { stdout, stderr } = this.flushOutput();

      if (res.error) {
        this.closeActiveQuery();
        return {
          status: 'error',
          hasMore: false,
          stdout,
          stderr,
          error: res.message ?? stderr.join('\n') ?? 'Erro de execução Prolog.',
        };
      }

      if (res.value) {
        const bindingsText = formatBindingsObject(res.value);
        const hasMore = !res.done;
        if (!hasMore) {
          this.closeActiveQuery();
        }
        return {
          status: bindingsText ? 'solution' : 'true',
          bindingsText: bindingsText || undefined,
          hasMore,
          stdout,
          stderr,
        };
      }

      this.closeActiveQuery();
      return {
        status: 'false',
        hasMore: false,
        stdout,
        stderr,
      };
    } catch (err) {
      this.closeActiveQuery();
      const { stdout, stderr } = this.flushOutput();
      return {
        status: 'error',
        hasMore: false,
        stdout,
        stderr,
        error: err instanceof Error ? err.message : 'Erro ao avançar na consulta.',
      };
    }
  }
}

export const sharedSwiplEngine = new SwiplBrowserEngine();
