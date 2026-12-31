import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Loader2, RotateCcw, Terminal, Trash2 } from 'lucide-react';
import type { CompilerSettings } from '@/src/lib/editor/compilerSettings';
import { PrologConsoleSettingsMenu } from './PrologConsoleSettingsMenu';

export type ConsoleEntryKind = 'info' | 'query' | 'solution' | 'true' | 'false' | 'error' | 'output';

export interface ConsoleEntry {
  id: string;
  kind: ConsoleEntryKind;
  text: string;
}

export interface PrologConsolePaneProps {
  entries: ConsoleEntry[];
  queryInput: string;
  hasMoreSolutions: boolean;
  isBusy: boolean;
  engineState: 'idle' | 'loading' | 'ready' | 'error';
  engineError?: string | null;
  compilerSettings: CompilerSettings;
  settingsSaveStatus: 'saved' | 'saving' | 'local';
  onPatchCompilerSettings: (patch: Partial<CompilerSettings>) => void;
  onResetCompilerSettings: () => void;
  onImportLocalFile?: (fileName: string, content: string) => void;
  onQueryInputChange: (val: string) => void;
  onRunQuery: (overrideQuery?: string) => void;
  onNextSolution: () => void;
  onAcceptAndCloseQuery: () => void;
  onClearConsole: () => void;
  onRestartEngine: () => void;
  onHistoryNav: (direction: 'up' | 'down') => void;
}

function getEntryColor(kind: ConsoleEntryKind): string {
  switch (kind) {
    case 'query':
      return 'text-[#d4d4d4]';
    case 'solution':
      return 'text-[#b5cea8]';
    case 'true':
      return 'text-[#4ec9b0] font-semibold';
    case 'false':
      return 'text-[#ce9178] font-semibold';
    case 'error':
      return 'text-[#f48771]';
    case 'output':
      return 'text-[#e5e5e5]';
    default:
      return 'text-[#6a9955]';
  }
}

export function PrologConsolePane({
  entries,
  queryInput,
  hasMoreSolutions,
  isBusy,
  engineState,
  engineError,
  compilerSettings,
  settingsSaveStatus,
  onPatchCompilerSettings,
  onResetCompilerSettings,
  onImportLocalFile,
  onQueryInputChange,
  onRunQuery,
  onNextSolution,
  onAcceptAndCloseQuery,
  onClearConsole,
  onRestartEngine,
  onHistoryNav,
}: PrologConsolePaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries, hasMoreSolutions, engineState]);

  const focusTerminal = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().length > 0) return;
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      onClearConsole();
      return;
    }

    if (hasMoreSolutions) {
      if (e.key === ';' || e.key === ' ') {
        e.preventDefault();
        onNextSolution();
        return;
      }
      if (e.key === 'Enter' || e.key === '.') {
        e.preventDefault();
        onAcceptAndCloseQuery();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onAcceptAndCloseQuery();
        return;
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (isBusy) return;
      const trimmed = queryInput.trim().toLowerCase();
      if (trimmed === 'clear' || trimmed === 'clear.' || trimmed === 'limpar' || trimmed === 'limpar.') {
        onQueryInputChange('');
        onClearConsole();
        return;
      }
      onRunQuery();
      onQueryInputChange('');
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      onHistoryNav('up');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onHistoryNav('down');
    }
  };

  return (
    <section
      aria-label="Console"
      onClick={focusTerminal}
      className="bg-[#181818] text-[#cccccc] flex flex-col flex-1 min-h-[calc(100dvh-11rem)] lg:min-h-0 lg:h-full overflow-hidden cursor-text"
    >
      {/* Minimal Terminal Header */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="h-9 px-3 bg-[#252526] border-b border-[#2d2d2d] flex items-center justify-between gap-2 shrink-0 cursor-default select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[#c5c5c5] shrink-0" aria-hidden="true" />
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#e0e0e0] truncate">
            Console
          </h2>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onRestartEngine}
            disabled={isBusy}
            aria-label="Reiniciar console"
            title="Reiniciar console"
            className="w-6 h-6 rounded text-[#a0a0a0] hover:text-white hover:bg-[#37373d] disabled:opacity-40 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f97316]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClearConsole}
            aria-label="Limpar console"
            title="Limpar console (Ctrl+L)"
            className="w-6 h-6 rounded text-[#a0a0a0] hover:text-white hover:bg-[#37373d] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f97316]"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <PrologConsoleSettingsMenu
            settings={compilerSettings}
            saveStatus={settingsSaveStatus}
            onPatch={onPatchCompilerSettings}
            onReset={onResetCompilerSettings}
            onImportLocalFile={onImportLocalFile}
          />
        </div>
      </div>

      {/* Authentic Scrollback + Inline Terminal Prompt */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-4 py-3 font-code text-[13px] leading-[22px] space-y-1 bg-[#181818]"
      >
        {engineState === 'loading' && (
          <div className="flex items-center gap-2 text-[#858585] text-[12px]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4ec9b0] shrink-0" aria-hidden="true" />
            <span>% A iniciar terminal...</span>
          </div>
        )}

        {engineState === 'error' && engineError && (
          <pre className="whitespace-pre-wrap break-words text-[#f48771] text-[12px]">
            {`ERROR: ${engineError}`}
          </pre>
        )}

        {entries.length === 0 && engineState !== 'loading' && engineState !== 'error' && (
          <p className="text-[#6a9955] italic">
            % Escreve uma consulta Prolog e pressiona Enter (ex.: progenitor(joao, X).).
          </p>
        )}

        {entries.map((entry) => (
          <pre
            key={entry.id}
            className={`whitespace-pre-wrap break-words font-code ${getEntryColor(entry.kind)}`}
          >
            {entry.text}
          </pre>
        ))}

        {/* Inline Interactive Prompt (No Boxed Input Bar!) */}
        <div className="flex items-baseline gap-2 pt-0.5">
          {hasMoreSolutions ? (
            <>
              <span className="text-[#4ec9b0] font-semibold select-none shrink-0">
                [; próxima | Enter parar]
              </span>
              <input
                ref={inputRef}
                type="text"
                aria-label="Próxima solução"
                value=""
                onChange={() => {}}
                onKeyDown={handleKeyDown}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-code text-[13px] leading-[22px] text-[#e5e5e5] caret-[#4ec9b0] focus:outline-none"
              />
            </>
          ) : (
            <>
              <label
                htmlFor="prolog-terminal-prompt"
                className="text-[#f97316] font-bold select-none shrink-0"
              >
                ?-
              </label>
              <input
                id="prolog-terminal-prompt"
                ref={inputRef}
                type="text"
                value={queryInput}
                onChange={(e) => onQueryInputChange(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={engineState === 'loading'}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-code text-[13px] leading-[22px] text-[#e5e5e5] caret-white focus:outline-none disabled:opacity-50"
              />
            </>
          )}
        </div>
      </div>

      {/* Matching thin bottom status strip */}
      <div className="h-[22px] px-3 bg-[#1e1e1e] border-t border-[#2d2d2d] text-[#858585] text-[11px] font-sans flex items-center justify-between gap-2 select-none shrink-0">
        <span>{isBusy ? 'A executar...' : hasMoreSolutions ? 'Mais soluções (;)' : 'Pronto'}</span>
        <span>Ctrl+L limpar</span>
      </div>
    </section>
  );
}
