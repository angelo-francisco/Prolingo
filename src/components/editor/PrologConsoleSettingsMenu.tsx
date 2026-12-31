import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  FileUp,
  Loader2,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { AnimatedPresence } from '@/src/components/ui/Motion';
import {
  COMPILER_SETTING_GROUPS,
  DEFAULT_COMPILER_SETTINGS,
  countNonDefaultSettings,
  filterCompilerSettings,
  type CompilerSettingDefinition,
  type CompilerSettingGroup,
  type CompilerSettings,
} from '@/src/lib/editor/compilerSettings';

export interface PrologConsoleSettingsMenuProps {
  settings: CompilerSettings;
  saveStatus: 'saved' | 'saving' | 'local';
  animated?: boolean;
  onPatch: (patch: Partial<CompilerSettings>) => void;
  onReset: () => void;
  onImportLocalFile?: (fileName: string, content: string) => void;
}

function groupIcon(group: CompilerSettingGroup) {
  switch (group) {
    case 'permissions':
      return <Shield className="w-3 h-3 text-[#f97316]" aria-hidden="true" />;
    case 'compiler':
      return <Wrench className="w-3 h-3 text-[#4ec9b0]" aria-hidden="true" />;
    default:
      return <Terminal className="w-3 h-3 text-[#9cdcfe]" aria-hidden="true" />;
  }
}

export function PrologConsoleSettingsMenu({
  settings,
  saveStatus,
  animated = true,
  onPatch,
  onReset,
  onImportLocalFile,
}: PrologConsoleSettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const modifiedCount = useMemo(() => countNonDefaultSettings(settings), [settings]);
  const filtered = useMemo(() => filterCompilerSettings(search), [search]);

  const grouped = useMemo(() => {
    const map = new Map<CompilerSettingGroup, CompilerSettingDefinition[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return COMPILER_SETTING_GROUPS.map((g) => ({
      ...g,
      items: map.get(g.id) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggle = (key: keyof CompilerSettings) => {
    const current = settings[key];
    if (typeof current !== 'boolean') return;
    onPatch({ [key]: !current } as Partial<CompilerSettings>);
  };

  const handleSelect = (key: keyof CompilerSettings, value: string) => {
    onPatch({ [key]: value } as Partial<CompilerSettings>);
  };

  const handleLocalFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setImportError(null);
    if (!file) return;
    if (file.size > 100_000) {
      setImportError('O ficheiro deve ter menos de 100 KB.');
      return;
    }
    try {
      const text = await file.text();
      onImportLocalFile?.(file.name, text);
      setOpen(false);
    } catch {
      setImportError('Não foi possível ler o ficheiro selecionado.');
    }
  };

  const saveLabel =
    saveStatus === 'saving'
      ? 'A guardar...'
      : saveStatus === 'local'
        ? 'Guardado localmente'
        : 'Guardado';

  return (
    <div ref={containerRef} className="relative flex items-center shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Configurações do compilador"
        title={
          modifiedCount > 0
            ? `Configurações do compilador (${modifiedCount} alterada${modifiedCount === 1 ? '' : 's'})`
            : 'Configurações do compilador'
        }
        className={`relative w-6 h-6 rounded flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f97316] ${
          open
            ? 'bg-[#37373d] text-white'
            : 'text-[#a0a0a0] hover:text-white hover:bg-[#37373d]'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        {modifiedCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[#f97316]"
          />
        )}
      </button>

      <AnimatedPresence
        open={open}
        preset="dropdown-down"
        animated={animated}
        role="menu"
        aria-label="Opções do compilador e do console"
        className="absolute right-0 top-full mt-1.5 z-50 w-[312px] sm:w-[348px] max-w-[calc(100vw-1rem)] rounded-lg bg-[#252526] border border-[#454545] shadow-2xl text-[#d4d4d4] overflow-hidden flex flex-col"
      >
        {/* Header + Search */}
        <div className="p-2.5 border-b border-[#343434] bg-[#202021] space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#f97316] shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#e5e5e5] truncate">
                Compilador e Permissões
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar configurações"
              className="w-5 h-5 rounded text-[#8c8c8c] hover:text-white hover:bg-[#37373d] flex items-center justify-center transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#858585] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              role="searchbox"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar opções..."
              aria-label="Pesquisar configurações do compilador"
              className="w-full h-8 pl-8 pr-7 rounded-md bg-[#1a1a1b] border border-[#3c3c3c] text-[12px] text-[#e5e5e5] placeholder:text-[#787878] focus:outline-none focus:border-[#f97316] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpar pesquisa"
                className="w-5 h-5 absolute right-1.5 top-1/2 -translate-y-1/2 rounded text-[#858585] hover:text-white flex items-center justify-center"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Setting Groups */}
        <div className="max-h-[min(60vh,380px)] overflow-y-auto divide-y divide-[#303031]">
          {grouped.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-[#8c8c8c]">
              Nenhuma opção encontrada para &ldquo;{search}&rdquo;.
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.id} className="py-1.5">
                <div className="px-3 py-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9a9a9a]">
                  {groupIcon(group.id)}
                  <span>{group.label}</span>
                </div>

                {group.items.map((def) => {
                  const isToggle = def.control === 'toggle';
                  const checked = isToggle ? Boolean(settings[def.key]) : false;
                  const isModified = settings[def.key] !== DEFAULT_COMPILER_SETTINGS[def.key];

                  return (
                    <div
                      key={def.key}
                      className="px-3 py-2 hover:bg-[#2d2d30] transition-colors flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[12px] font-medium text-[#e5e5e5] leading-snug">
                              {def.label}
                            </span>
                            {isModified && (
                              <span
                                title="Alterada do padrão"
                                className="w-1.5 h-1.5 rounded-full bg-[#f97316] shrink-0"
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-[#959595] leading-snug mt-0.5">
                            {def.description}
                          </p>
                        </div>

                        {isToggle ? (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={def.label}
                            onClick={() => handleToggle(def.key)}
                            className={`relative mt-0.5 w-8 h-[18px] rounded-full shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f97316] ${
                              checked ? 'bg-[#f97316]' : 'bg-[#3f3f46]'
                            }`}
                          >
                            <span
                              className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform duration-150 ${
                                checked ? 'translate-x-[16px]' : 'translate-x-[2px]'
                              }`}
                            />
                          </button>
                        ) : (
                          <select
                            aria-label={def.label}
                            value={String(settings[def.key])}
                            onChange={(e) => handleSelect(def.key, e.target.value)}
                            className="mt-0.5 h-7 px-2 rounded bg-[#1a1a1b] border border-[#3c3c3c] text-[11px] text-[#e5e5e5] shrink-0 focus:outline-none focus:border-[#f97316]"
                          >
                            {def.options?.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {def.key === 'allowLocalFileLoad' && onImportLocalFile && (
                        <div className="pt-0.5">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pl,.pro,.txt"
                            className="hidden"
                            onChange={(e) => void handleLocalFileChange(e)}
                          />
                          <button
                            type="button"
                            disabled={!settings.allowLocalFileLoad}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium bg-[#1e1e1e] border border-[#3c3c3c] text-[#d4d4d4] hover:text-white hover:border-[#f97316]/70 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            <FileUp className="w-3 h-3 text-[#f97316]" aria-hidden="true" />
                            <span>
                              {settings.allowLocalFileLoad
                                ? 'Carregar .pl do computador'
                                : 'Ativa a opção acima para importar .pl'}
                            </span>
                          </button>
                          {importError && (
                            <p role="alert" className="text-[11px] text-[#f48771] mt-1">
                              {importError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer: save indicator & reset */}
        <div className="px-3 py-2 bg-[#202021] border-t border-[#343434] flex items-center justify-between gap-2 shrink-0 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#9a9a9a] min-w-0 truncate">
            {saveStatus === 'saving' ? (
              <Loader2 className="w-3 h-3 animate-spin text-[#9cdcfe] shrink-0" aria-hidden="true" />
            ) : (
              <Check className="w-3 h-3 text-[#89d185] shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{saveLabel}</span>
          </span>

          <button
            type="button"
            disabled={modifiedCount === 0}
            onClick={() => {
              onReset();
              setImportError(null);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-[#cccccc] hover:text-white hover:bg-[#37373d] disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Repor padrão</span>
          </button>
        </div>
      </AnimatedPresence>
    </div>
  );
}
