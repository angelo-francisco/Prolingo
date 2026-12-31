import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractWorkspaceSymbols,
  getPrologCompletions,
  getTokenAtCursor,
} from './prologAutocomplete';

test('getTokenAtCursor detects identifier prefix and skips comments', () => {
  assert.deepEqual(getTokenAtCursor('mem', 3), { prefix: 'mem', start: 0, end: 3 });
  assert.deepEqual(getTokenAtCursor('pai(X, Y) :- prog', 17), {
    prefix: 'prog',
    start: 13,
    end: 17,
  });
  assert.equal(getTokenAtCursor('% comentario mem', 16), null);
  assert.equal(getTokenAtCursor('pai(', 4), null);
});

test('extractWorkspaceSymbols extracts unique predicate heads with arity', () => {
  const src = `
    progenitor(joao, maria).
    progenitor(joao, pedro).
    avo(X, Z) :- progenitor(X, Y), progenitor(Y, Z).
  `;
  const syms = extractWorkspaceSymbols([src]);
  assert.deepEqual(
    syms.map((s) => s.label),
    ['progenitor/2', 'avo/2']
  );
  assert.equal(syms[0].insertText, 'progenitor(A, B)');
});

test('getPrologCompletions prioritizes user predicates over builtins', () => {
  const results = getPrologCompletions('pro', ['progenitor(joao, maria).']);
  assert.equal(results[0].label, 'progenitor/2');
  assert.equal(results[0].kind, 'predicate');

  const builtins = getPrologCompletions('app', []);
  assert.equal(builtins[0].label, 'append/3');
});

test('getPrologCompletions includes snippets and respects limit', () => {
  const snippets = getPrologCompletions('reg', []);
  assert.ok(snippets.some((item) => item.label === 'regra'));
  const capped = getPrologCompletions('a', [], 4);
  assert.equal(capped.length, 4);
});
