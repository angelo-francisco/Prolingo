import { Code2, Play } from 'lucide-react';

interface CodeCardProps {
  fileName: string;
  badgeText?: string;
  code: string;
  highlightedLine?: number;
  errorLine?: number;
  editable?: boolean;
  disabled?: boolean;
  onChange?: (next: string) => void;
  onRun?: () => void;
  quickTokens?: string[];
  onInsertToken?: (token: string) => void;
}

export function CodeCard({
  fileName,
  badgeText,
  code,
  highlightedLine,
  errorLine,
  editable = false,
  disabled = false,
  onChange,
  onRun,
  quickTokens,
  onInsertToken,
}: CodeCardProps) {
  const lines = code.split('\n');
  const displayLines = Math.max(lines.length, editable ? 4 : 1);

  return (
    <div className="editor-dark rounded-3xl overflow-hidden animate-pop-in">
      {/* Header Bar */}
      <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          {editable && <Code2 className="w-4 h-4 text-slate-400 shrink-0" />}
          <span className="font-code text-xs font-semibold text-slate-200 tracking-wide truncate">
            {fileName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {badgeText && (
            <span className="text-[11px] font-bold text-slate-300 tracking-tight">
              {badgeText}
            </span>
          )}
          {onRun && (
            <button
              type="button"
              disabled={disabled}
              onClick={onRun}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#C2410C] hover:bg-primary text-white text-xs font-extrabold px-3.5 py-1.5 transition-all active:scale-95 disabled:opacity-60"
            >
              <Play className="w-3 h-3 fill-white" />
              Executar
            </button>
          )}
        </div>
      </div>

      {/* Code Body */}
      {editable ? (
        <div className="flex items-start px-3 py-4 gap-2 font-code text-sm leading-7">
          <div
            aria-hidden="true"
            className="select-none flex flex-col items-end pr-2 text-slate-500 text-xs leading-7 tabular-nums"
          >
            {Array.from({ length: displayLines }).map((_, i) => {
              const lineNum = i + 1;
              const isError = errorLine === lineNum;
              return (
                <span
                  key={lineNum}
                  className={isError ? 'text-white font-bold' : ''}
                >
                  {lineNum}
                </span>
              );
            })}
          </div>
          <textarea
            value={code}
            disabled={disabled}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            rows={displayLines}
            onChange={(e) => onChange?.(e.target.value)}
            aria-label={`Editor de código ${fileName}`}
            className="flex-1 bg-transparent text-slate-100 font-code text-sm leading-7 resize-none focus:outline-none placeholder:text-slate-500"
            placeholder="Escreve o teu código Prolog aqui..."
          />
        </div>
      ) : (
        <div className="px-3 py-4 font-code text-sm leading-7 overflow-x-auto">
          {lines.map((line, i) => {
            const lineNum = i + 1;
            const isHighlighted = highlightedLine === lineNum;
            const isError = errorLine === lineNum;
            return (
              <div
                key={lineNum}
                className={`flex items-center gap-3 px-2 rounded-lg transition-colors ${
                  isHighlighted
                    ? 'bg-[#C2410C]/25 border-l-2 border-primary text-white'
                    : isError
                    ? 'bg-error/20 border-l-2 border-error text-white'
                    : ''
                }`}
              >
                <span
                  className={`w-4 text-right text-xs tabular-nums select-none ${
                    isHighlighted || isError ? 'text-slate-200 font-bold' : 'text-slate-500'
                  }`}
                >
                  {lineNum}
                </span>
                <span className="whitespace-pre text-slate-100">{line || ' '}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick-Insert Token Bar */}
      {editable && quickTokens && quickTokens.length > 0 && onInsertToken && (
        <div className="px-4 pb-4 pt-1 flex flex-wrap gap-2">
          {quickTokens.map((tok) => (
            <button
              key={tok}
              type="button"
              disabled={disabled}
              onClick={() => onInsertToken(tok)}
              className="font-code text-xs font-semibold px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-100 transition-all active:scale-95 disabled:opacity-50"
            >
              {tok}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
