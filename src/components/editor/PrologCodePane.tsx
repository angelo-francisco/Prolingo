import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import {
  Box,
  Check,
  Code2,
  FileCode2,
  FunctionSquare,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  getPrologCompletions,
  getTokenAtCursor,
  type CompletionItem,
  type CompletionKind,
  type TokenContext,
} from '@/src/lib/editor/prologAutocomplete';
import { PrologHighlight } from './PrologHighlight';

export interface PrologCodePaneProps {
  fileName: string | null;
  folderName?: string | null;
  content: string;
  workspaceSources: string[];
  saveStatus: 'saved' | 'saving' | 'dirty' | 'local';
  onChange: (value: string) => void;
  onConsultSilent?: () => void;
}

const LINE_HEIGHT_PX = 22;
const PADDING_TOP_PX = 12;
const PADDING_LEFT_PX = 16;

function kindIcon(kind: CompletionKind) {
  switch (kind) {
    case 'predicate':
      return <FunctionSquare className="w-3.5 h-3.5 text-[#dcdcaa] shrink-0" aria-hidden="true" />;
    case 'builtin':
      return <Box className="w-3.5 h-3.5 text-[#4ec9b0] shrink-0" aria-hidden="true" />;
    case 'snippet':
      return <Sparkles className="w-3.5 h-3.5 text-[#c586c0] shrink-0" aria-hidden="true" />;
    default:
      return <Code2 className="w-3.5 h-3.5 text-[#9cdcfe] shrink-0" aria-hidden="true" />;
  }
}

function getLineCol(text: string, cursor: number): { line: number; col: number } {
  const before = text.slice(0, Math.max(0, Math.min(text.length, cursor)));
  const lines = before.split('\n');
  return {
    line: lines.length,
    col: lines[lines.length - 1].length + 1,
  };
}

export function PrologCodePane({
  fileName,
  folderName,
  content,
  workspaceSources,
  saveStatus,
  onChange,
  onConsultSilent,
}: PrologCodePaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const codeWrapRef = useRef<HTMLDivElement>(null);

  const [cursor, setCursor] = useState(0);
  const [acOpen, setAcOpen] = useState(false);
  const [acToken, setAcToken] = useState<TokenContext | null>(null);
  const [acIndex, setAcIndex] = useState(0);
  const [acPos, setAcPos] = useState<{ top: number; left: number }>({ top: 32, left: 64 });

  const lineCount = Math.max(1, content.split('\n').length);
  const { line: activeLine, col: activeCol } = useMemo(
    () => getLineCol(content, cursor),
    [content, cursor]
  );

  const allSources = useMemo(
    () => (workspaceSources.length > 0 ? workspaceSources : [content]),
    [workspaceSources, content]
  );

  const suggestions = useMemo(() => {
    if (!acOpen || !acToken) return [];
    return getPrologCompletions(acToken.prefix, allSources, 8);
  }, [acOpen, acToken, allSources]);

  useEffect(() => {
    if (acIndex >= suggestions.length) {
      setAcIndex(0);
    }
  }, [suggestions.length, acIndex]);

  const popupRef = useRef<HTMLDivElement>(null);

  const computePopupCoords = useCallback(
    (el: HTMLTextAreaElement, pos: number, matchCount = 1, hasDoc = false) => {
      const textBefore = el.value.slice(0, pos);
      const lines = textBefore.split('\n');
      const rowIdx = lines.length - 1;
      const colLen = lines[rowIdx].length;
      const charWidth = 7.85;
      const rowTop = PADDING_TOP_PX + rowIdx * LINE_HEIGHT_PX - el.scrollTop;
      const rawTop = rowTop + LINE_HEIGHT_PX + 2;
      const rawLeft = PADDING_LEFT_PX + colLen * charWidth - el.scrollLeft;

      const wrapWidth = codeWrapRef.current?.clientWidth ?? 520;
      const wrapHeight = codeWrapRef.current?.clientHeight ?? 400;
      const maxWidth = wrapWidth - 290;

      const measuredHeight = popupRef.current?.offsetHeight;
      const estimatedHeight =
        measuredHeight && measuredHeight > 0
          ? measuredHeight
          : Math.min(matchCount, 8) * 30 + (hasDoc ? 32 : 4);

      const fitsBelow = rawTop + estimatedHeight <= wrapHeight - 8;
      const top = fitsBelow
        ? Math.max(8, rawTop)
        : Math.max(8, rowTop - estimatedHeight - 4);
      const left = Math.max(48, Math.min(Math.max(48, maxWidth), rawLeft + 44));
      return { top, left };
    },
    []
  );

  useEffect(() => {
    if (!acOpen || suggestions.length === 0 || !textareaRef.current) return;
    const raf = requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      const pos = textareaRef.current.selectionStart ?? cursor;
      const hasDoc = Boolean(suggestions[acIndex]?.documentation);
      const nextPos = computePopupCoords(textareaRef.current, pos, suggestions.length, hasDoc);
      setAcPos((prev) =>
        Math.abs(prev.top - nextPos.top) > 1 || Math.abs(prev.left - nextPos.left) > 1
          ? nextPos
          : prev
      );
    });
    return () => cancelAnimationFrame(raf);
  }, [acOpen, suggestions, acIndex, cursor, computePopupCoords]);

  const updateAutocomplete = useCallback(
    (nextText: string, nextCursor: number, forceOpen = false) => {
      const token = getTokenAtCursor(nextText, nextCursor);
      if (!token) {
        setAcOpen(false);
        setAcToken(null);
        return;
      }
      const matches = getPrologCompletions(token.prefix, allSources, 8);
      if (matches.length === 0 || (!forceOpen && token.prefix.length < 1)) {
        setAcOpen(false);
        setAcToken(null);
        return;
      }
      setAcToken(token);
      setAcIndex(0);
      setAcOpen(true);
      if (textareaRef.current) {
        setAcPos(
          computePopupCoords(
            textareaRef.current,
            nextCursor,
            matches.length,
            Boolean(matches[0]?.documentation)
          )
        );
      }
    },
    [allSources, computePopupCoords]
  );

  const acceptSuggestion = useCallback(
    (item: CompletionItem) => {
      const el = textareaRef.current;
      if (!acToken) return;
      const before = content.slice(0, acToken.start);
      const after = content.slice(acToken.end);
      const next = `${before}${item.insertText}${after}`;
      const nextCaret = acToken.start + item.insertText.length;
      onChange(next);
      setAcOpen(false);
      setAcToken(null);
      setCursor(nextCaret);
      requestAnimationFrame(() => {
        if (el) {
          el.focus();
          el.selectionStart = nextCaret;
          el.selectionEnd = nextCaret;
        }
      });
    },
    [acToken, content, onChange]
  );

  const syncScroll = () => {
    const el = textareaRef.current;
    if (!el) return;
    if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = el.scrollTop;
      highlightRef.current.scrollLeft = el.scrollLeft;
    }
    if (acOpen) setAcOpen(false);
  };

  const handleSelectOrMove = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    const nextCursor = e.currentTarget.selectionStart ?? 0;
    setCursor(nextCursor);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl/Cmd + Space opens autocomplete manually
    if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
      e.preventDefault();
      const pos = e.currentTarget.selectionStart ?? cursor;
      updateAutocomplete(content, pos, true);
      return;
    }

    // Ctrl/Cmd + Enter silently loads active file into SWI-Prolog
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      setAcOpen(false);
      onConsultSilent?.();
      return;
    }

    // Autocomplete keyboard navigation
    if (acOpen && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        acceptSuggestion(suggestions[acIndex] ?? suggestions[0]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setAcOpen(false);
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${content.slice(0, start)}    ${content.slice(end)}`;
      const caret = start + 4;
      onChange(next);
      setCursor(caret);
      requestAnimationFrame(() => {
        target.selectionStart = caret;
        target.selectionEnd = caret;
      });
    }
  };

  const saveIndicator = (() => {
    if (!fileName) return null;
    if (saveStatus === 'saving') {
      return (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9cdcfe] whitespace-nowrap shrink-0"
        >
          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
          <span>A salvar...</span>
        </span>
      );
    }
    if (saveStatus === 'dirty') {
      return (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#e5c07b] whitespace-nowrap shrink-0"
        >
          <span className="w-2 h-2 rounded-full bg-[#e5c07b]" aria-hidden="true" />
          <span>Não salvo</span>
        </span>
      );
    }
    if (saveStatus === 'local') {
      return (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#89d185] whitespace-nowrap shrink-0"
        >
          <Check className="w-3 h-3" aria-hidden="true" />
          <span>Salvo</span>
        </span>
      );
    }
    return (
      <span
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#89d185] whitespace-nowrap shrink-0"
      >
        <Check className="w-3 h-3" aria-hidden="true" />
        <span>Salvo</span>
      </span>
    );
  })();

  return (
    <section
      aria-label="Editor de código Prolog"
      className="bg-[#1e1e1e] text-[#d4d4d4] flex flex-col flex-1 min-h-[calc(100dvh-11rem)] lg:min-h-0 lg:h-full overflow-hidden border-r border-[#2d2d2d]"
    >
      {/* VS Code-style Tab Bar */}
      <div className="h-9 bg-[#252526] border-b border-[#2d2d2d] flex items-center justify-between gap-2 pr-3 shrink-0">
        <div className="flex items-center h-full min-w-0">
          {fileName ? (
            <div className="h-full px-3.5 bg-[#1e1e1e] border-t-2 border-t-[#f97316] border-r border-r-[#2d2d2d] flex items-center gap-2 min-w-0">
              <FileCode2 className="w-3.5 h-3.5 text-[#519aba] shrink-0" aria-hidden="true" />
              {folderName && (
                <span className="hidden md:inline text-[11px] text-[#858585] truncate max-w-[90px]">
                  {folderName}/
                </span>
              )}
              <span className="font-code text-[12.5px] font-medium text-white truncate">
                {fileName}
              </span>
              {saveStatus === 'dirty' && (
                <span
                  aria-label="Alterações por salvar"
                  className="w-2 h-2 rounded-full bg-white/80 shrink-0"
                />
              )}
            </div>
          ) : (
            <div className="px-3.5 text-[12px] text-[#858585]">Sem ficheiro aberto</div>
          )}
        </div>

        {/* Save status indicator */}
        <div className="flex items-center gap-2 shrink-0">{saveIndicator}</div>
      </div>

      {/* Code Surface with Gutter, Syntax Highlight & Autocomplete */}
      {fileName ? (
        <div
          ref={codeWrapRef}
          className="relative flex-1 min-h-0 flex overflow-hidden bg-[#1e1e1e]"
        >
          {/* Line Number Gutter */}
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-12 shrink-0 py-3 pr-3 text-right font-code text-[13px] leading-[22px] text-[#858585] select-none overflow-hidden bg-[#1e1e1e]"
          >
            {Array.from({ length: lineCount }, (_, idx) => {
              const isCurrent = idx + 1 === activeLine;
              return (
                <div
                  key={idx}
                  className={`h-[22px] ${isCurrent ? 'text-[#c6c6c6] font-medium' : ''}`}
                >
                  {idx + 1}
                </div>
              );
            })}
          </div>

          {/* Layered Highlighter + Transparent Input */}
          <div className="relative flex-1 min-w-0 h-full overflow-hidden">
            {/* Highlight Overlay */}
            <div
              ref={highlightRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 py-3 px-4 font-code text-[13px] leading-[22px] overflow-hidden whitespace-pre"
            >
              <PrologHighlight code={content} />
            </div>

            {/* Active line subtle tint */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 h-[22px] bg-white/[0.04]"
              style={{
                top: PADDING_TOP_PX + (activeLine - 1) * LINE_HEIGHT_PX - (textareaRef.current?.scrollTop ?? 0),
              }}
            />

            <textarea
              ref={textareaRef}
              aria-label={`Código de ${fileName}`}
              value={content}
              onChange={(e) => {
                const next = e.target.value;
                const pos = e.target.selectionStart ?? next.length;
                onChange(next);
                setCursor(pos);
                updateAutocomplete(next, pos, false);
              }}
              onScroll={syncScroll}
              onKeyDown={handleKeyDown}
              onClick={handleSelectOrMove}
              onKeyUp={handleSelectOrMove}
              onBlur={() => {
                setTimeout(() => setAcOpen(false), 120);
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              placeholder="% Escreve factos e regras em Prolog... (Ctrl+Espaço para autocomplete)"
              className="relative z-10 w-full h-full resize-none bg-transparent py-3 px-4 font-code text-[13px] leading-[22px] text-transparent caret-white selection:bg-[#264f78]/80 placeholder:text-[#555555] focus:outline-none overflow-auto whitespace-pre"
            />
          </div>

          {/* Floating VS Code-style Autocomplete Menu */}
          {acOpen && suggestions.length > 0 && (
            <div
              ref={popupRef}
              role="listbox"
              aria-label="Sugestões de autocomplete"
              style={{ top: acPos.top, left: acPos.left }}
              className="absolute z-30 w-72 max-w-[calc(100%-3rem)] rounded-md bg-[#252526] border border-[#454545] shadow-2xl overflow-hidden text-[12px] font-code"
            >
              {suggestions.map((item, idx) => {
                const isSelected = idx === acIndex;
                return (
                  <button
                    key={`${item.kind}-${item.label}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      acceptSuggestion(item);
                    }}
                    className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#04395e] text-white'
                        : 'text-[#cccccc] hover:bg-[#2a2d2e]'
                    }`}
                  >
                    {kindIcon(item.kind)}
                    <span className="font-semibold truncate">{item.label}</span>
                    <span className="ml-auto text-[11px] text-[#9a9a9a] truncate max-w-[120px]">
                      {item.detail}
                    </span>
                  </button>
                );
              })}
              {suggestions[acIndex]?.documentation && (
                <div className="px-2.5 py-1.5 border-t border-[#3c3c3c] bg-[#1e1e1e] text-[11px] font-sans text-[#b5b5b5]">
                  {suggestions[acIndex].documentation}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#858585] gap-2">
          <FileCode2 className="w-10 h-10 text-[#454545]" aria-hidden="true" />
          <p className="text-sm font-medium">Seleciona ou cria um ficheiro .pl para começar.</p>
        </div>
      )}

      {/* Minimal VS Code Status Bar */}
      <div className="h-[22px] px-3 bg-[#007acc] text-white/95 text-[11px] font-sans flex items-center justify-between gap-4 select-none shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="truncate font-medium">Prolog</span>
          <span className="hidden sm:inline text-white/80">Ctrl+Espaço: sugerir</span>
        </div>
        <div className="flex items-center gap-3 shrink-0 tabular-nums">
          <span>
            Ln {activeLine}, Col {activeCol}
          </span>
          <span className="hidden sm:inline">Espaços: 4</span>
          <span className="hidden sm:inline">UTF-8</span>
        </div>
      </div>
    </section>
  );
}
