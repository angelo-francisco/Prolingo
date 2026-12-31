export interface GuestEditorFile {
  id: string;
  name: string;
  content: string;
  updatedAt: string;
}

export interface GuestEditorState {
  files: GuestEditorFile[];
  activeFileId: string;
}

export const EDITOR_LIMITS = {
  maxFolderNameLength: 80,
  maxFileNameLength: 100,
  maxFileContentLength: 100_000,
  maxFoldersPerUser: 40,
  maxFilesPerUser: 200,
  maxFilesGuest: 40,
} as const;

export const GUEST_EDITOR_STORAGE_KEY = 'prolingo.guest_editor.v1';

export const STARTER_FAMILIA_CODE = `% Base de conhecimento: Árvore genealógica
% Escreve consultas diretamente no Console ao lado (Ctrl+Enter recarrega).

progenitor(joao, maria).
progenitor(joao, pedro).
progenitor(maria, ana).
progenitor(maria, bruno).
progenitor(pedro, carla).

homem(joao).
homem(pedro).
homem(bruno).
mulher(maria).
mulher(ana).
mulher(carla).

pai(X, Y) :- progenitor(X, Y), homem(X).
mae(X, Y) :- progenitor(X, Y), mulher(X).
avo(X, Z) :- progenitor(X, Y), progenitor(Y, Z).
irmao_ou_irma(X, Y) :-
    progenitor(P, X),
    progenitor(P, Y),
    X \\= Y.
`;

export const STARTER_LISTAS_CODE = `% Operações clássicas com listas em Prolog

soma_lista([], 0).
soma_lista([H|T], Soma) :-
    soma_lista(T, Resto),
    Soma is H + Resto.

tamanho([], 0).
tamanho([_|T], N) :-
    tamanho(T, N1),
    N is N1 + 1.

pertence(X, [X|_]).
pertence(X, [_|T]) :-
    pertence(X, T).
`;

export const STARTER_EMPTY_FILE_TEMPLATE = (fileName: string) =>
  `% ${fileName}\n% Escreve aqui os teus factos e regras Prolog.\n\n`;

export const SAMPLE_QUERIES_BY_NAME: Record<string, string[]> = {
  'familia.pl': [
    'progenitor(joao, X).',
    'avo(joao, N).',
    'irmao_ou_irma(ana, X).',
    'mae(X, ana).',
  ],
  'listas.pl': [
    'soma_lista([1, 2, 3, 4], S).',
    'tamanho([a, b, c], N).',
    'pertence(X, [prolog, logica, wasm]).',
    'append(A, B, [1, 2, 3]).',
  ],
};

export function createDefaultGuestFiles(nowIso = new Date().toISOString()): GuestEditorFile[] {
  return [
    {
      id: 'guest-familia',
      name: 'familia.pl',
      content: STARTER_FAMILIA_CODE,
      updatedAt: nowIso,
    },
    {
      id: 'guest-listas',
      name: 'listas.pl',
      content: STARTER_LISTAS_CODE,
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultGuestState(nowIso = new Date().toISOString()): GuestEditorState {
  const files = createDefaultGuestFiles(nowIso);
  return {
    files,
    activeFileId: files[0].id,
  };
}

/**
 * Sanitizes a Prolog filename, trimming whitespace, replacing unsafe characters,
 * and guaranteeing a `.pl` extension. Returns null if empty/invalid.
 */
export function normalizePrologFileName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip any directory separators so filenames stay inside their folder.
  const base = trimmed.replace(/[\\/]+/g, '_').replace(/\s+/g, '_');
  const withoutDangerous = base.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!withoutDangerous || withoutDangerous === '.' || withoutDangerous === '..') {
    return null;
  }

  let withExt = withoutDangerous;
  if (withExt.endsWith('.')) {
    withExt = withExt.slice(0, -1);
  }
  if (!withExt) return null;

  if (!withExt.toLowerCase().endsWith('.pl')) {
    withExt = `${withExt}.pl`;
  }

  // Strip leading dots (like ".pl")
  const stem = withExt.slice(0, -3).replace(/^\.+/, '');
  if (!stem) return null;

  const finalName = `${stem}.pl`;
  if (finalName.length > EDITOR_LIMITS.maxFileNameLength) {
    return `${stem.slice(0, EDITOR_LIMITS.maxFileNameLength - 3)}.pl`;
  }
  return finalName;
}

export function validateFolderName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { ok: false, error: 'Escreve um nome para a pasta.' };
  }
  if (trimmed.length > EDITOR_LIMITS.maxFolderNameLength) {
    return {
      ok: false,
      error: `O nome da pasta deve ter no máximo ${EDITOR_LIMITS.maxFolderNameLength} caracteres.`,
    };
  }
  if (/[\\/]/.test(trimmed)) {
    return { ok: false, error: 'O nome da pasta não pode conter barras (/ ou \\).' };
  }
  return { ok: true, name: trimmed };
}

export function validateFileName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const normalized = normalizePrologFileName(raw);
  if (!normalized) {
    return { ok: false, error: 'Nome de ficheiro inválido. Usa letras, números ou _.' };
  }
  return { ok: true, name: normalized };
}

export function hasDuplicateName(
  names: string[],
  candidate: string,
  ignore?: string
): boolean {
  const target = candidate.trim().toLowerCase();
  const skip = ignore?.trim().toLowerCase();
  return names.some((n) => {
    const lower = n.trim().toLowerCase();
    if (skip && lower === skip) return false;
    return lower === target;
  });
}

/**
 * Normalizes a Prolog console query: strips leading `?-` or `:-`,
 * trims whitespace, and ensures a single trailing period `.`.
 */
export function normalizePrologQuery(raw: string): { ok: true; goal: string } | { ok: false; error: string } {
  let cleaned = raw.trim();
  if (!cleaned) {
    return { ok: false, error: 'Escreve uma consulta Prolog (ex.: progenitor(joao, X).).' };
  }
  if (cleaned.startsWith('?-')) {
    cleaned = cleaned.slice(2).trim();
  }
  if (!cleaned) {
    return { ok: false, error: 'Escreve o objetivo após "?-".' };
  }
  // Remove trailing whitespace and normalize trailing period
  while (cleaned.endsWith('.')) {
    cleaned = cleaned.slice(0, -1).trimEnd();
  }
  if (!cleaned) {
    return { ok: false, error: 'Consulta inválida.' };
  }
  return { ok: true, goal: `${cleaned}.` };
}

/**
 * Builds safe virtual filesystem path for SWI-Prolog WASM.
 */
export function toVirtualPrologPath(key: string, fileName: string): string {
  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';
  const safeName = normalizePrologFileName(fileName) ?? 'programa.pl';
  return `/workspace/${safeKey}_${safeName}`;
}

/**
 * Extracts quick clickable query suggestions from a file's Prolog source code.
 */
export function extractSuggestedQueries(fileName: string, content: string): string[] {
  const preset = SAMPLE_QUERIES_BY_NAME[fileName.toLowerCase()];
  if (preset && preset.length > 0 && content.includes(preset[0].split('(')[0])) {
    return preset;
  }

  const seen = new Set<string>();
  const suggestions: string[] = [];
  const headRegex = /^\s*([a-z][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*(?::-[^\n]*|\.)/gm;

  let match: RegExpExecArray | null;
  while ((match = headRegex.exec(content)) !== null && suggestions.length < 4) {
    const predicate = match[1];
    const argsRaw = match[2].trim();
    if (!argsRaw) continue;
    const arity = argsRaw.split(',').length;
    if (arity < 1 || arity > 4) continue;
    const signature = `${predicate}/${arity}`;
    if (seen.has(signature)) continue;
    seen.add(signature);

    const placeholders = Array.from({ length: arity }, (_, idx) =>
      String.fromCharCode(65 + idx)
    );
    suggestions.push(`${predicate}(${placeholders.join(', ')}).`);
  }

  return suggestions;
}

export function generateLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadGuestEditorState(storage: Pick<Storage, 'getItem'> | null): GuestEditorState {
  if (!storage) return createDefaultGuestState();
  try {
    const raw = storage.getItem(GUEST_EDITOR_STORAGE_KEY);
    if (!raw) return createDefaultGuestState();
    const parsed = JSON.parse(raw) as Partial<GuestEditorState>;
    if (!Array.isArray(parsed.files) || parsed.files.length === 0) {
      return createDefaultGuestState();
    }
    const validFiles: GuestEditorFile[] = [];
    for (const entry of parsed.files.slice(0, EDITOR_LIMITS.maxFilesGuest)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Partial<GuestEditorFile>;
      const safeName = typeof e.name === 'string' ? normalizePrologFileName(e.name) : null;
      if (!safeName || typeof e.id !== 'string' || !e.id.trim()) continue;
      const content =
        typeof e.content === 'string'
          ? e.content.slice(0, EDITOR_LIMITS.maxFileContentLength)
          : '';
      validFiles.push({
        id: e.id.slice(0, 80),
        name: safeName,
        content,
        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString(),
      });
    }
    if (validFiles.length === 0) {
      return createDefaultGuestState();
    }
    const activeFileId = validFiles.some((f) => f.id === parsed.activeFileId)
      ? String(parsed.activeFileId)
      : validFiles[0].id;
    return { files: validFiles, activeFileId };
  } catch {
    return createDefaultGuestState();
  }
}

export function saveGuestEditorState(
  storage: Pick<Storage, 'setItem'> | null,
  state: GuestEditorState
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(GUEST_EDITOR_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
