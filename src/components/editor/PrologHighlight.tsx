import { memo, type ReactNode } from 'react';

const TOKEN_REGEX =
  /(%[^\n]*|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\b\d+(?:\.\d+)?\b|:-|-->|\\\+|\\=|=:=|=\\=|=<|>=|\b(?:is|mod|rem|not|true|false|fail)\b|[A-Z_][a-zA-Z0-9_]*|[a-z][a-zA-Z0-9_]*(?=\s*\()|[a-z][a-zA-Z0-9_]*|[()[\]{}.,;|!])/g;

function highlightLine(line: string, lineIndex: number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const tok = match[0];
    let className = 'text-[#d4d4d4]';

    if (tok.startsWith('%')) {
      className = 'text-[#6a9955] italic';
    } else if (tok.startsWith("'") || tok.startsWith('"')) {
      className = 'text-[#ce9178]';
    } else if (/^\d/.test(tok)) {
      className = 'text-[#b5cea8]';
    } else if (
      tok === ':-' ||
      tok === '-->' ||
      tok === '\\+' ||
      tok === '\\=' ||
      tok === '=:=' ||
      tok === '=\\=' ||
      tok === '=<' ||
      tok === '>=' ||
      tok === 'is' ||
      tok === 'mod' ||
      tok === 'rem' ||
      tok === 'not' ||
      tok === 'true' ||
      tok === 'false' ||
      tok === 'fail'
    ) {
      className = 'text-[#c586c0]';
    } else if (tok === '!') {
      className = 'text-[#f44747] font-semibold';
    } else if (/^[A-Z_]/.test(tok)) {
      className = 'text-[#9cdcfe]';
    } else if (/^[a-z]/.test(tok)) {
      const after = line.slice(TOKEN_REGEX.lastIndex);
      if (/^\s*\(/.test(after)) {
        className = 'text-[#dcdcaa]';
      } else {
        className = 'text-[#4ec9b0]';
      }
    } else if (/^[()[\]{}|]/.test(tok)) {
      className = 'text-[#ffd700]';
    }

    nodes.push(
      <span key={`${lineIndex}-${tokenIdx++}`} className={className}>
        {tok}
      </span>
    );
    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes;
}

export const PrologHighlight = memo(function PrologHighlight({ code }: { code: string }) {
  const lines = code.split('\n');
  return (
    <>
      {lines.map((line, i) => (
        <div key={i} className="min-h-[22px] whitespace-pre">
          {line.length > 0 ? highlightLine(line, i) : ' '}
        </div>
      ))}
    </>
  );
});
