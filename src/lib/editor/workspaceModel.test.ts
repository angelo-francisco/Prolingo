import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUEST_EDITOR_STORAGE_KEY,
  createDefaultGuestState,
  extractSuggestedQueries,
  hasDuplicateName,
  loadGuestEditorState,
  normalizePrologFileName,
  normalizePrologQuery,
  saveGuestEditorState,
  toVirtualPrologPath,
  validateFileName,
  validateFolderName,
} from './workspaceModel';

test('normalizePrologFileName appends .pl and sanitizes unsafe characters', () => {
  assert.equal(normalizePrologFileName('familia'), 'familia.pl');
  assert.equal(normalizePrologFileName('  minha lista.pl  '), 'minha_lista.pl');
  assert.equal(normalizePrologFileName('../segredo/grafo'), '_segredo_grafo.pl');
  assert.equal(normalizePrologFileName(''), null);
  assert.equal(normalizePrologFileName('...'), null);
  assert.equal(normalizePrologFileName('.pl'), null);
  assert.equal(validateFileName('regras').ok, true);
  assert.equal(validateFileName('   ').ok, false);
});

test('validateFolderName rejects empty, slashes, and oversized names', () => {
  assert.deepEqual(validateFolderName('  Ficha 1  '), { ok: true, name: 'Ficha 1' });
  assert.equal(validateFolderName('').ok, false);
  assert.equal(validateFolderName('a/b').ok, false);
  assert.equal(validateFolderName('a\\b').ok, false);
  assert.equal(validateFolderName('x'.repeat(81)).ok, false);
});

test('hasDuplicateName is case-insensitive and respects ignore', () => {
  assert.equal(hasDuplicateName(['Familia.pl', 'listas.pl'], 'familia.pl'), true);
  assert.equal(hasDuplicateName(['Familia.pl', 'listas.pl'], 'familia.pl', 'Familia.pl'), false);
  assert.equal(hasDuplicateName(['Familia.pl'], 'grafo.pl'), false);
});

test('normalizePrologQuery strips ?- and enforces trailing period', () => {
  assert.deepEqual(normalizePrologQuery('?- progenitor(joao, X)'), {
    ok: true,
    goal: 'progenitor(joao, X).',
  });
  assert.deepEqual(normalizePrologQuery('member(X, [1,2,3])..'), {
    ok: true,
    goal: 'member(X, [1,2,3]).',
  });
  assert.equal(normalizePrologQuery('   ').ok, false);
  assert.equal(normalizePrologQuery('?-   ').ok, false);
});

test('toVirtualPrologPath generates safe /workspace path', () => {
  assert.equal(toVirtualPrologPath('abc/123', 'meu ficheiro'), '/workspace/abc_123_meu_ficheiro.pl');
});

test('extractSuggestedQueries uses presets or derives predicate signatures', () => {
  const preset = extractSuggestedQueries('familia.pl', 'progenitor(joao, maria).');
  assert.ok(preset.includes('progenitor(joao, X).'));

  const custom = extractSuggestedQueries(
    'grafo.pl',
    'aresta(a, b).\naresta(b, c).\ncaminho(X, Y) :- aresta(X, Y).\n'
  );
  assert.deepEqual(custom, ['aresta(A, B).', 'caminho(A, B).']);
});

test('guest editor state round-trips through storage and recovers from corrupt JSON', () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  const initial = createDefaultGuestState('2026-01-01T00:00:00.000Z');
  assert.equal(saveGuestEditorState(storage, initial), true);
  const loaded = loadGuestEditorState(storage);
  assert.equal(loaded.files.length, 2);
  assert.equal(loaded.activeFileId, initial.activeFileId);

  // Corrupt payload safely falls back to defaults
  map.set(GUEST_EDITOR_STORAGE_KEY, '{not-json');
  const recovered = loadGuestEditorState(storage);
  assert.equal(recovered.files.length, 2);
  assert.equal(recovered.files[0].name, 'familia.pl');
});
