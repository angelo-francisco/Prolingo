export type CompletionKind = 'predicate' | 'builtin' | 'keyword' | 'snippet';

export interface CompletionItem {
  label: string;
  insertText: string;
  kind: CompletionKind;
  detail: string;
  documentation?: string;
}

export interface TokenContext {
  prefix: string;
  start: number;
  end: number;
}

const BUILTIN_COMPLETIONS: CompletionItem[] = [
  { label: 'member/2', insertText: 'member(X, Lista)', kind: 'builtin', detail: 'member(?Elem, ?List)', documentation: 'Verdadeiro se Elem pertence a List.' },
  { label: 'append/3', insertText: 'append(L1, L2, Res)', kind: 'builtin', detail: 'append(?List1, ?List2, ?List1AndList2)', documentation: 'Concatena ou divide duas listas.' },
  { label: 'length/2', insertText: 'length(Lista, N)', kind: 'builtin', detail: 'length(?List, ?Int)', documentation: 'Relaciona uma lista com o seu tamanho.' },
  { label: 'reverse/2', insertText: 'reverse(Lista, Rev)', kind: 'builtin', detail: 'reverse(?List1, ?List2)', documentation: 'Inverte a ordem dos elementos da lista.' },
  { label: 'sort/2', insertText: 'sort(Lista, Ord)', kind: 'builtin', detail: 'sort(+List, -Sorted)', documentation: 'Ordena uma lista removendo duplicados.' },
  { label: 'msort/2', insertText: 'msort(Lista, Ord)', kind: 'builtin', detail: 'msort(+List, -Sorted)', documentation: 'Ordena uma lista mantendo duplicados.' },
  { label: 'last/2', insertText: 'last(Lista, Ultimo)', kind: 'builtin', detail: 'last(?List, ?Last)', documentation: 'Unifica Ultimo com o último elemento da lista.' },
  { label: 'nth0/3', insertText: 'nth0(Idx, Lista, Elem)', kind: 'builtin', detail: 'nth0(?Index, ?List, ?Elem)', documentation: 'Elemento no índice I (base 0).' },
  { label: 'nth1/3', insertText: 'nth1(Idx, Lista, Elem)', kind: 'builtin', detail: 'nth1(?Index, ?List, ?Elem)', documentation: 'Elemento no índice I (base 1).' },
  { label: 'findall/3', insertText: 'findall(Modelo, Objetivo, Lista)', kind: 'builtin', detail: 'findall(+Template, :Goal, -Bag)', documentation: 'Recolhe todas as soluções de Objetivo numa lista.' },
  { label: 'bagof/3', insertText: 'bagof(Modelo, Objetivo, Lista)', kind: 'builtin', detail: 'bagof(+Template, :Goal, -Bag)', documentation: 'Agrupa soluções de Objetivo.' },
  { label: 'setof/3', insertText: 'setof(Modelo, Objetivo, Conj)', kind: 'builtin', detail: 'setof(+Template, :Goal, -Set)', documentation: 'Recolhe soluções ordenadas e sem duplicados.' },
  { label: 'forall/2', insertText: 'forall(Cond, Acao)', kind: 'builtin', detail: 'forall(:Cond, :Action)', documentation: 'Verdadeiro se para toda Cond, Acao tem sucesso.' },
  { label: 'between/3', insertText: 'between(Min, Max, X)', kind: 'builtin', detail: 'between(+Low, +High, ?Value)', documentation: 'Gera inteiros entre Min e Max.' },
  { label: 'succ/2', insertText: 'succ(N0, N1)', kind: 'builtin', detail: 'succ(?Int1, ?Int2)', documentation: 'Relaciona um inteiro não-negativo ao sucessor.' },
  { label: 'plus/3', insertText: 'plus(A, B, C)', kind: 'builtin', detail: 'plus(?Int1, ?Int2, ?Int3)', documentation: 'A + B = C com aritmética reversível.' },
  { label: 'sum_list/2', insertText: 'sum_list(Lista, Soma)', kind: 'builtin', detail: 'sum_list(+List, -Sum)', documentation: 'Soma todos os números da lista.' },
  { label: 'max_list/2', insertText: 'max_list(Lista, Max)', kind: 'builtin', detail: 'max_list(+List, -Max)', documentation: 'Maior elemento numérico da lista.' },
  { label: 'min_list/2', insertText: 'min_list(Lista, Min)', kind: 'builtin', detail: 'min_list(+List, -Min)', documentation: 'Menor elemento numérico da lista.' },
  { label: 'maplist/2', insertText: 'maplist(Pred, Lista)', kind: 'builtin', detail: 'maplist(:Goal, ?List)', documentation: 'Aplica Pred a cada elemento da lista.' },
  { label: 'maplist/3', insertText: 'maplist(Pred, L1, L2)', kind: 'builtin', detail: 'maplist(:Goal, ?List1, ?List2)', documentation: 'Transforma L1 em L2 aplicando Pred.' },
  { label: 'include/3', insertText: 'include(Pred, Lista, Filt)', kind: 'builtin', detail: 'include(:Goal, +List1, ?List2)', documentation: 'Mantém elementos que satisfazem Pred.' },
  { label: 'exclude/3', insertText: 'exclude(Pred, Lista, Filt)', kind: 'builtin', detail: 'exclude(:Goal, +List1, ?List2)', documentation: 'Remove elementos que satisfazem Pred.' },
  { label: 'write/1', insertText: 'write(Termo)', kind: 'builtin', detail: 'write(+Term)', documentation: 'Escreve Termo no console.' },
  { label: 'writeln/1', insertText: 'writeln(Termo)', kind: 'builtin', detail: 'writeln(+Term)', documentation: 'Escreve Termo seguido de nova linha.' },
  { label: 'nl/0', insertText: 'nl', kind: 'builtin', detail: 'nl', documentation: 'Escreve uma nova linha.' },
  { label: 'format/2', insertText: "format('~w~n', [Valor])", kind: 'builtin', detail: 'format(+Format, :Arguments)', documentation: 'Escreve texto formatado.' },
  { label: 'is/2', insertText: 'is ', kind: 'keyword', detail: '-Number is +Expr', documentation: 'Avalia uma expressão aritmética.' },
  { label: 'true/0', insertText: 'true', kind: 'keyword', detail: 'true', documentation: 'Tem sempre sucesso.' },
  { label: 'false/0', insertText: 'false', kind: 'keyword', detail: 'false', documentation: 'Falha sempre.' },
  { label: 'fail/0', insertText: 'fail', kind: 'keyword', detail: 'fail', documentation: 'Força backtracking.' },
  { label: 'not/1', insertText: '\\+ Objetivo', kind: 'keyword', detail: '\\+ :Goal', documentation: 'Negação por falha.' },
  { label: 'var/1', insertText: 'var(X)', kind: 'builtin', detail: 'var(@Term)', documentation: 'Verdadeiro se Term é variável livre.' },
  { label: 'nonvar/1', insertText: 'nonvar(X)', kind: 'builtin', detail: 'nonvar(@Term)', documentation: 'Verdadeiro se Term está instanciado.' },
  { label: 'atom/1', insertText: 'atom(X)', kind: 'builtin', detail: 'atom(@Term)', documentation: 'Verdadeiro se Term é átomo.' },
  { label: 'number/1', insertText: 'number(X)', kind: 'builtin', detail: 'number(@Term)', documentation: 'Verdadeiro se Term é número.' },
  { label: 'integer/1', insertText: 'integer(X)', kind: 'builtin', detail: 'integer(@Term)', documentation: 'Verdadeiro se Term é inteiro.' },
  { label: 'is_list/1', insertText: 'is_list(X)', kind: 'builtin', detail: 'is_list(@Term)', documentation: 'Verdadeiro se Term é lista própria.' },
  { label: 'compound/1', insertText: 'compound(X)', kind: 'builtin', detail: 'compound(@Term)', documentation: 'Verdadeiro se Term é termo composto.' },
  { label: 'functor/3', insertText: 'functor(Termo, Nome, Aridade)', kind: 'builtin', detail: 'functor(?Term, ?Name, ?Arity)', documentation: 'Decompõe ou constrói um termo.' },
  { label: 'arg/3', insertText: 'arg(N, Termo, Arg)', kind: 'builtin', detail: 'arg(?Arg, +Term, ?Value)', documentation: 'Acede ao N-ésimo argumento de Termo.' },
  { label: 'copy_term/2', insertText: 'copy_term(T1, T2)', kind: 'builtin', detail: 'copy_term(+In, -Out)', documentation: 'Copia um termo com variáveis frescas.' },
  { label: 'assertz/1', insertText: 'assertz(Clausula)', kind: 'builtin', detail: 'assertz(+Term)', documentation: 'Adiciona uma cláusula no fim da base.' },
  { label: 'retract/1', insertText: 'retract(Clausula)', kind: 'builtin', detail: 'retract(+Term)', documentation: 'Remove uma cláusula dinâmica.' },
  { label: 'dynamic/1', insertText: ':- dynamic pred/1.', kind: 'snippet', detail: 'Diretiva dynamic', documentation: 'Declara predicado modificável em execução.' },
  { label: 'use_module/1', insertText: ':- use_module(library(lists)).', kind: 'snippet', detail: 'Importar biblioteca', documentation: 'Carrega uma biblioteca padrão SWI-Prolog.' },
  { label: 'regra', insertText: 'nome(X, Y) :-\n    condicao(X, Y).', kind: 'snippet', detail: 'Modelo de regra', documentation: 'Cria uma nova regra Prolog.' },
  { label: 'lista_rec', insertText: 'pred([]).\npred([H|T]) :-\n    pred(T).', kind: 'snippet', detail: 'Recursão em lista', documentation: 'Modelo base + passo recursivo para listas.' },
];

export function getTokenAtCursor(text: string, cursor: number): TokenContext | null {
  const safeCursor = Math.max(0, Math.min(text.length, cursor));
  let start = safeCursor;
  while (start > 0 && /[a-zA-Z0-9_:]/.test(text[start - 1])) {
    start--;
  }
  const prefix = text.slice(start, safeCursor);
  if (!prefix || prefix === ':') return null;
  // Don't trigger inside single-line comments
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineBefore = text.slice(lineStart, start);
  if (lineBefore.includes('%')) return null;

  return {
    prefix,
    start,
    end: safeCursor,
  };
}

/**
 * Extracts user-defined predicate heads (e.g. `pai/2`, `soma_lista/2`)
 * and unique variable/atom identifiers from source files.
 */
export function extractWorkspaceSymbols(sources: string[]): CompletionItem[] {
  const predMap = new Map<string, CompletionItem>();
  const headRegex = /^\s*([a-z][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*(?::-[^\n]*|\.)/gm;

  for (const src of sources) {
    let match: RegExpExecArray | null;
    while ((match = headRegex.exec(src)) !== null) {
      const name = match[1];
      const rawArgs = match[2].trim();
      const args = rawArgs ? rawArgs.split(',').map((a) => a.trim()) : [];
      const key = `${name}/${args.length}`;
      if (predMap.has(key)) continue;

      const templateArgs =
        args.length > 0
          ? args.map((_, i) => String.fromCharCode(65 + (i % 26))).join(', ')
          : '';
      predMap.set(key, {
        label: key,
        insertText: args.length > 0 ? `${name}(${templateArgs})` : name,
        kind: 'predicate',
        detail: `${name}(${args.join(', ')})`,
        documentation: 'Definido neste ficheiro/pasta.',
      });
    }
  }

  return Array.from(predMap.values());
}

/**
 * Returns ranked autocomplete suggestions for a given prefix.
 */
export function getPrologCompletions(
  prefix: string,
  sources: string[],
  limit = 10
): CompletionItem[] {
  const needle = prefix.trim().toLowerCase();
  if (!needle) return [];

  const symbols = extractWorkspaceSymbols(sources);
  const all = [...symbols, ...BUILTIN_COMPLETIONS];
  const seen = new Set<string>();
  const scored: Array<{ score: number; item: CompletionItem }> = [];

  for (const item of all) {
    const labelLower = item.label.toLowerCase();
    const nameOnly = labelLower.split('/')[0];
    if (seen.has(labelLower)) continue;

    let score = 999;
    if (nameOnly === needle) {
      score = item.kind === 'predicate' ? 0 : 1;
    } else if (nameOnly.startsWith(needle)) {
      score = item.kind === 'predicate' ? 2 : item.kind === 'builtin' ? 3 : 4;
    } else if (labelLower.startsWith(needle)) {
      score = 5;
    } else if (nameOnly.includes(needle)) {
      score = item.kind === 'predicate' ? 6 : 7;
    } else {
      continue;
    }

    seen.add(labelLower);
    scored.push({ score, item });
  }

  scored.sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label));
  return scored.slice(0, limit).map((s) => s.item);
}
