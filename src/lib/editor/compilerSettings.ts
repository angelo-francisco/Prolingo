export type DoubleQuotesMode = 'string' | 'chars' | 'codes';
export type UnknownPredicateMode = 'error' | 'fail' | 'warning';
export type OccursCheckMode = 'false' | 'true' | 'error';
export type AnswerDepthMode = '10' | '30' | 'unlimited';

export interface CompilerSettings {
  // Permissions
  allowLocalFileLoad: boolean;
  allowFileWrite: boolean;
  allowDynamicDb: boolean;
  allowExternalLibraries: boolean;
  // Compiler & SWI-Prolog flags
  strictIso: boolean;
  allowOptimise: boolean;
  quietMode: boolean;
  doubleQuotes: DoubleQuotesMode;
  unknownPredicate: UnknownPredicateMode;
  occursCheck: OccursCheckMode;
  answerDepth: AnswerDepthMode;
  singletonWarnings: boolean;
  discontiguousWarnings: boolean;
  // Console & Workflow
  consultEntireFolder: boolean;
  autoConsultBeforeQuery: boolean;
  clearConsoleOnConsult: boolean;
  showTiming: boolean;
}

export const COMPILER_SETTINGS_STORAGE_KEY = 'prolingo.compiler_settings.v1';

export const DEFAULT_COMPILER_SETTINGS: CompilerSettings = {
  allowLocalFileLoad: false,
  allowFileWrite: false,
  allowDynamicDb: true,
  allowExternalLibraries: true,
  strictIso: false,
  allowOptimise: false,
  quietMode: true,
  doubleQuotes: 'string',
  unknownPredicate: 'error',
  occursCheck: 'false',
  answerDepth: '30',
  singletonWarnings: true,
  discontiguousWarnings: true,
  consultEntireFolder: true,
  autoConsultBeforeQuery: true,
  clearConsoleOnConsult: false,
  showTiming: false,
};

export type CompilerSettingGroup = 'permissions' | 'compiler' | 'console';

export interface CompilerSettingOption {
  value: string;
  label: string;
}

export interface CompilerSettingDefinition {
  key: keyof CompilerSettings;
  group: CompilerSettingGroup;
  label: string;
  description: string;
  control: 'toggle' | 'select';
  options?: CompilerSettingOption[];
  keywords: string[];
  badge?: string;
}

export const COMPILER_SETTING_GROUPS: { id: CompilerSettingGroup; label: string }[] = [
  { id: 'permissions', label: 'Permissões' },
  { id: 'compiler', label: 'Compilador e Flags' },
  { id: 'console', label: 'Console e Fluxo' },
];

export const COMPILER_SETTING_DEFINITIONS: CompilerSettingDefinition[] = [
  // Permissions
  {
    key: 'allowLocalFileLoad',
    group: 'permissions',
    label: 'Carregar ficheiros locais',
    description: 'Autoriza consult/1, load_files/2, open/3 de leitura e importação de .pl do computador.',
    control: 'toggle',
    keywords: ['local', 'locais', 'ficheiro', 'ficheiros', 'arquivo', 'arquivos', 'importar', 'consult', 'load_files', 'ensure_loaded', 'open', 'disco'],
    badge: 'Permissão',
  },
  {
    key: 'allowFileWrite',
    group: 'permissions',
    label: 'Escrita em ficheiros virtuais',
    description: 'Autoriza open/3 em modo write/append e tell/1 no sistema de ficheiros do motor.',
    control: 'toggle',
    keywords: ['escrita', 'write', 'append', 'tell', 'gravar', 'ficheiro', 'ficheiros', 'arquivo', 'arquivos', 'fs'],
    badge: 'Permissão',
  },
  {
    key: 'allowDynamicDb',
    group: 'permissions',
    label: 'Base dinâmica (assert/retract)',
    description: 'Permite modificar factos em execução com assert/1, retract/1 e abolish/1.',
    control: 'toggle',
    keywords: ['assert', 'asserta', 'assertz', 'retract', 'retractall', 'abolish', 'dinamico', 'base'],
  },
  {
    key: 'allowExternalLibraries',
    group: 'permissions',
    label: 'Autoload de bibliotecas',
    description: 'Permite ao SWI-Prolog carregar bibliotecas padrão (lists, apply, clpfd) automaticamente.',
    control: 'toggle',
    keywords: ['autoload', 'biblioteca', 'library', 'use_module', 'lists', 'clpfd', 'import'],
  },

  // Compiler & Flags
  {
    key: 'strictIso',
    group: 'compiler',
    label: 'Modo ISO estrito',
    description: 'Ativa a flag iso para seguir estritamente a norma ISO Prolog.',
    control: 'toggle',
    keywords: ['iso', 'norma', 'estrito', 'strict', 'flag', 'compatibilidade'],
  },
  {
    key: 'allowOptimise',
    group: 'compiler',
    label: 'Otimizar compilação',
    description: 'Ativa a flag optimise para otimizações aritméticas e de cláusulas.',
    control: 'toggle',
    keywords: ['optimise', 'optimize', 'otimizar', 'performance', 'velocidade', 'compilar'],
  },
  {
    key: 'quietMode',
    group: 'compiler',
    label: 'Modo silencioso',
    description: 'Reduz mensagens informativas do motor ao carregar ficheiros.',
    control: 'toggle',
    keywords: ['verbose', 'silent', 'silencioso', 'quiet', 'logs', 'mensagens'],
  },
  {
    key: 'doubleQuotes',
    group: 'compiler',
    label: 'Interpretação de aspas duplas',
    description: 'Define o tipo criado por literais entre aspas duplas ("abc").',
    control: 'select',
    options: [
      { value: 'string', label: 'string' },
      { value: 'chars', label: 'chars (lista)' },
      { value: 'codes', label: 'codes (ASCII)' },
    ],
    keywords: ['aspas', 'double_quotes', 'string', 'chars', 'codes', 'texto'],
  },
  {
    key: 'unknownPredicate',
    group: 'compiler',
    label: 'Predicado desconhecido',
    description: 'Comportamento ao chamar um predicado que ainda não foi definido.',
    control: 'select',
    options: [
      { value: 'error', label: 'Erro' },
      { value: 'fail', label: 'Falhar (false)' },
      { value: 'warning', label: 'Aviso' },
    ],
    keywords: ['unknown', 'desconhecido', 'erro', 'fail', 'warning', 'aviso', 'predicado'],
  },
  {
    key: 'occursCheck',
    group: 'compiler',
    label: 'Occurs check',
    description: 'Previne unificações cíclicas infinitas como X = f(X).',
    control: 'select',
    options: [
      { value: 'false', label: 'Desligado' },
      { value: 'true', label: 'Falhar' },
      { value: 'error', label: 'Erro' },
    ],
    keywords: ['occurs_check', 'ciclo', 'infinito', 'unificacao', 'recursivo'],
  },
  {
    key: 'answerDepth',
    group: 'compiler',
    label: 'Profundidade das respostas',
    description: 'Limite máximo de elementos/níveis exibidos em listas e termos longos.',
    control: 'select',
    options: [
      { value: '10', label: 'Curto (10)' },
      { value: '30', label: 'Normal (30)' },
      { value: 'unlimited', label: 'Completa' },
    ],
    keywords: ['depth', 'profundidade', 'lista', 'truncar', 'resposta', 'limite', 'write_options'],
  },
  {
    key: 'singletonWarnings',
    group: 'compiler',
    label: 'Avisos de variáveis singleton',
    description: 'Avisa quando uma variável aparece apenas uma vez numa cláusula.',
    control: 'toggle',
    keywords: ['singleton', 'variavel', 'aviso', 'warning', 'style_check'],
  },
  {
    key: 'discontiguousWarnings',
    group: 'compiler',
    label: 'Avisos de cláusulas descontíguas',
    description: 'Avisa quando cláusulas do mesmo predicado estão separadas no ficheiro.',
    control: 'toggle',
    keywords: ['discontiguous', 'descontiguo', 'aviso', 'warning', 'style_check'],
  },

  // Console & Workflow
  {
    key: 'consultEntireFolder',
    group: 'console',
    label: 'Consultar pasta inteira',
    description: 'Carrega todos os ficheiros .pl da pasta ativa em vez de apenas o separador atual.',
    control: 'toggle',
    keywords: ['pasta', 'folder', 'todos', 'ficheiros', 'arquivos', 'projeto'],
  },
  {
    key: 'autoConsultBeforeQuery',
    group: 'console',
    label: 'Recarregar antes de consultar',
    description: 'Atualiza automaticamente o motor quando o código muda antes de executar no console.',
    control: 'toggle',
    keywords: ['auto', 'recarregar', 'consult', 'automatico', 'atualizar'],
  },
  {
    key: 'clearConsoleOnConsult',
    group: 'console',
    label: 'Limpar console ao recarregar',
    description: 'Apaga o histórico anterior sempre que o código é recarregado no motor.',
    control: 'toggle',
    keywords: ['limpar', 'clear', 'historico', 'console', 'recarregar'],
  },
  {
    key: 'showTiming',
    group: 'console',
    label: 'Mostrar tempo de execução',
    description: 'Exibe a duração em milissegundos após cada consulta no console.',
    control: 'toggle',
    keywords: ['tempo', 'timing', 'ms', 'duracao', 'benchmark', 'velocidade'],
  },
];

const DOUBLE_QUOTES_VALUES: readonly DoubleQuotesMode[] = ['string', 'chars', 'codes'];
const UNKNOWN_PREDICATE_VALUES: readonly UnknownPredicateMode[] = ['error', 'fail', 'warning'];
const OCCURS_CHECK_VALUES: readonly OccursCheckMode[] = ['false', 'true', 'error'];
const ANSWER_DEPTH_VALUES: readonly AnswerDepthMode[] = ['10', '30', 'unlimited'];

function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

function pickBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

export function sanitizeCompilerSettings(raw: unknown): CompilerSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_COMPILER_SETTINGS;
  return {
    allowLocalFileLoad: pickBool(src.allowLocalFileLoad, d.allowLocalFileLoad),
    allowFileWrite: pickBool(src.allowFileWrite, d.allowFileWrite),
    allowDynamicDb: pickBool(src.allowDynamicDb, d.allowDynamicDb),
    allowExternalLibraries: pickBool(src.allowExternalLibraries, d.allowExternalLibraries),
    strictIso: pickBool(src.strictIso, d.strictIso),
    allowOptimise: pickBool(src.allowOptimise, d.allowOptimise),
    quietMode: pickBool(src.quietMode, d.quietMode),
    doubleQuotes: pickEnum(src.doubleQuotes, DOUBLE_QUOTES_VALUES, d.doubleQuotes),
    unknownPredicate: pickEnum(src.unknownPredicate, UNKNOWN_PREDICATE_VALUES, d.unknownPredicate),
    occursCheck: pickEnum(src.occursCheck, OCCURS_CHECK_VALUES, d.occursCheck),
    answerDepth: pickEnum(src.answerDepth, ANSWER_DEPTH_VALUES, d.answerDepth),
    singletonWarnings: pickBool(src.singletonWarnings, d.singletonWarnings),
    discontiguousWarnings: pickBool(src.discontiguousWarnings, d.discontiguousWarnings),
    consultEntireFolder: pickBool(src.consultEntireFolder, d.consultEntireFolder),
    autoConsultBeforeQuery: pickBool(src.autoConsultBeforeQuery, d.autoConsultBeforeQuery),
    clearConsoleOnConsult: pickBool(src.clearConsoleOnConsult, d.clearConsoleOnConsult),
    showTiming: pickBool(src.showTiming, d.showTiming),
  };
}

function normalizeForSearch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function filterCompilerSettings(searchQuery: string): CompilerSettingDefinition[] {
  const needle = normalizeForSearch(searchQuery);
  if (!needle) return COMPILER_SETTING_DEFINITIONS;

  const groupLabels = new Map(
    COMPILER_SETTING_GROUPS.map((g) => [g.id, normalizeForSearch(g.label)])
  );

  return COMPILER_SETTING_DEFINITIONS.filter((def) => {
    const haystack = [
      normalizeForSearch(def.label),
      normalizeForSearch(def.description),
      groupLabels.get(def.group) ?? '',
      ...def.keywords.map(normalizeForSearch),
    ].join(' ');
    return needle.split(/\s+/).every((part) => haystack.includes(part));
  });
}

export function countNonDefaultSettings(settings: CompilerSettings): number {
  let count = 0;
  for (const key of Object.keys(DEFAULT_COMPILER_SETTINGS) as (keyof CompilerSettings)[]) {
    if (settings[key] !== DEFAULT_COMPILER_SETTINGS[key]) {
      count += 1;
    }
  }
  return count;
}

/**
 * Generates SWI-Prolog runtime directives matching the active compiler settings.
 */
export function buildSwiplFlagDirectives(settings: CompilerSettings): string[] {
  const maxDepthOption =
    settings.answerDepth === 'unlimited' ? '0' : settings.answerDepth;

  return [
    `set_prolog_flag(iso, ${settings.strictIso ? 'true' : 'false'})`,
    `set_prolog_flag(optimise, ${settings.allowOptimise ? 'true' : 'false'})`,
    `set_prolog_flag(autoload, ${settings.allowExternalLibraries ? 'true' : 'false'})`,
    `set_prolog_flag(verbose, ${settings.quietMode ? 'silent' : 'normal'})`,
    `set_prolog_flag(double_quotes, ${settings.doubleQuotes})`,
    `set_prolog_flag(unknown, ${settings.unknownPredicate})`,
    `set_prolog_flag(occurs_check, ${settings.occursCheck})`,
    `set_prolog_flag(answer_write_options, [quoted(true), portray(true), max_depth(${maxDepthOption}), spacing(next_argument)])`,
    `style_check(${settings.singletonWarnings ? '+singleton' : '-singleton'})`,
    `style_check(${settings.discontiguousWarnings ? '+discontiguous' : '-discontiguous'})`,
  ];
}

/**
 * Lightweight pre-flight guard for user-entered console queries when explicit
 * compiler permissions are turned off.
 */
export function checkQueryPermission(
  rawQuery: string,
  settings: CompilerSettings
): { allowed: true } | { allowed: false; message: string } {
  const normalized = rawQuery.replace(/^\s*\?-\s*/, '');

  if (!settings.allowLocalFileLoad) {
    if (
      /(?:^|[\s,(;])(consult|reconsult|load_files|ensure_loaded|see|open_any)\s*\(/.test(normalized) ||
      /(?:^|[\s,(;])open\s*\([^)]*,\s*read\s*,/.test(normalized) ||
      /(?:^|[\s,(;])\[\s*'[^']*\.pl'\s*\]/.test(normalized)
    ) {
      return {
        allowed: false,
        message:
          'Permissão necessária: ativa "Carregar ficheiros locais" nas configurações do console.',
      };
    }
  }

  if (!settings.allowFileWrite) {
    if (
      /(?:^|[\s,(;])(tell|append|open_null_stream)\s*\(/.test(normalized) ||
      /(?:^|[\s,(;])open\s*\([^)]*,\s*(write|append|update)\s*,/.test(normalized)
    ) {
      return {
        allowed: false,
        message:
          'Permissão necessária: ativa "Escrita em ficheiros virtuais" nas configurações do console.',
      };
    }
  }

  if (!settings.allowDynamicDb) {
    if (
      /(?:^|[\s,(;])(assert|asserta|assertz|retract|retractall|abolish)\s*\(/.test(normalized)
    ) {
      return {
        allowed: false,
        message:
          'Permissão necessária: ativa "Base dinâmica (assert/retract)" nas configurações do console.',
      };
    }
  }

  if (!settings.allowExternalLibraries) {
    if (/(?:^|[\s,(;])(use_module|require)\s*\(/.test(normalized)) {
      return {
        allowed: false,
        message:
          'Permissão necessária: ativa "Autoload de bibliotecas" nas configurações do console.',
      };
    }
  }

  return { allowed: true };
}

export function loadLocalCompilerSettings(
  storage: Pick<Storage, 'getItem'> | null
): CompilerSettings {
  if (!storage) return { ...DEFAULT_COMPILER_SETTINGS };
  try {
    const raw = storage.getItem(COMPILER_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_COMPILER_SETTINGS };
    return sanitizeCompilerSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_COMPILER_SETTINGS };
  }
}

export function saveLocalCompilerSettings(
  storage: Pick<Storage, 'setItem'> | null,
  settings: CompilerSettings
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(COMPILER_SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeCompilerSettings(settings)));
    return true;
  } catch {
    return false;
  }
}
