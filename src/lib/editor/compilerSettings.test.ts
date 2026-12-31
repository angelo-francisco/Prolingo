import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_COMPILER_SETTINGS,
  buildSwiplFlagDirectives,
  checkQueryPermission,
  countNonDefaultSettings,
  filterCompilerSettings,
  loadLocalCompilerSettings,
  sanitizeCompilerSettings,
  saveLocalCompilerSettings,
} from './compilerSettings';

test('sanitizeCompilerSettings rejects invalid values and preserves valid overrides', () => {
  const result = sanitizeCompilerSettings({
    allowLocalFileLoad: true,
    doubleQuotes: 'chars',
    unknownPredicate: 'bogus',
    occursCheck: 42,
    answerDepth: 'unlimited',
    showTiming: true,
  });
  assert.equal(result.allowLocalFileLoad, true);
  assert.equal(result.doubleQuotes, 'chars');
  assert.equal(result.unknownPredicate, 'error');
  assert.equal(result.occursCheck, 'false');
  assert.equal(result.answerDepth, 'unlimited');
  assert.equal(result.showTiming, true);
  assert.equal(result.allowDynamicDb, true);
});

test('filterCompilerSettings matches labels, keywords, and ignores accents', () => {
  const localHits = filterCompilerSettings('arquivos locais');
  assert.ok(localHits.some((item) => item.key === 'allowLocalFileLoad'));

  const isoHits = filterCompilerSettings('ISO');
  assert.ok(isoHits.some((item) => item.key === 'strictIso'));

  const unifHits = filterCompilerSettings('unificacao');
  assert.ok(unifHits.some((item) => item.key === 'occursCheck'));

  assert.equal(filterCompilerSettings('zzzz_inexistente').length, 0);
});

test('countNonDefaultSettings tracks exact difference count', () => {
  assert.equal(countNonDefaultSettings(DEFAULT_COMPILER_SETTINGS), 0);
  assert.equal(
    countNonDefaultSettings({
      ...DEFAULT_COMPILER_SETTINGS,
      allowLocalFileLoad: true,
      strictIso: true,
      answerDepth: '10',
    }),
    3
  );
});

test('buildSwiplFlagDirectives emits expected SWI-Prolog flags', () => {
  const directives = buildSwiplFlagDirectives({
    ...DEFAULT_COMPILER_SETTINGS,
    strictIso: true,
    doubleQuotes: 'codes',
    answerDepth: 'unlimited',
    singletonWarnings: false,
  });
  assert.ok(directives.includes('set_prolog_flag(iso, true)'));
  assert.ok(directives.includes('set_prolog_flag(double_quotes, codes)'));
  assert.ok(directives.some((d) => d.includes('max_depth(0)')));
  assert.ok(directives.includes('style_check(-singleton)'));
});

test('checkQueryPermission enforces disabled compiler permissions', () => {
  const strict = {
    ...DEFAULT_COMPILER_SETTINGS,
    allowLocalFileLoad: false,
    allowFileWrite: false,
    allowDynamicDb: false,
    allowExternalLibraries: false,
  };

  assert.equal(checkQueryPermission("consult('extra.pl').", strict).allowed, false);
  assert.equal(checkQueryPermission("open('/workspace/a.txt', write, S).", strict).allowed, false);
  assert.equal(checkQueryPermission('assertz(pai(a, b)).', strict).allowed, false);
  assert.equal(checkQueryPermission('use_module(library(lists)).', strict).allowed, false);
  assert.equal(checkQueryPermission('progenitor(joao, X).', strict).allowed, true);

  const permissive = {
    ...DEFAULT_COMPILER_SETTINGS,
    allowLocalFileLoad: true,
    allowFileWrite: true,
    allowDynamicDb: true,
    allowExternalLibraries: true,
  };
  assert.equal(checkQueryPermission("consult('extra.pl').", permissive).allowed, true);
  assert.equal(checkQueryPermission("open('/workspace/a.txt', write, S).", permissive).allowed, true);
  assert.equal(checkQueryPermission('assertz(pai(a, b)).', permissive).allowed, true);
  assert.equal(checkQueryPermission('use_module(library(lists)).', permissive).allowed, true);
});

test('local storage helpers round-trip settings and recover from corrupt JSON', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  const custom = { ...DEFAULT_COMPILER_SETTINGS, allowLocalFileLoad: true, showTiming: true };
  assert.equal(saveLocalCompilerSettings(mockStorage, custom), true);
  assert.deepEqual(loadLocalCompilerSettings(mockStorage), custom);

  map.set('prolingo.compiler_settings.v1', '{broken-json');
  assert.deepEqual(loadLocalCompilerSettings(mockStorage), DEFAULT_COMPILER_SETTINGS);
});
