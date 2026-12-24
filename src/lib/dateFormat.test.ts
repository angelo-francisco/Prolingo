import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMemberSince } from './dateFormat';

const NOW = new Date('2026-12-24T12:00:00.000Z');

test('formatMemberSince handles today, yesterday, and days', () => {
  assert.equal(formatMemberSince('2026-12-24', NOW), 'Membro desde hoje');
  assert.equal(formatMemberSince('2026-12-24T01:00:00.000Z', NOW), 'Membro desde hoje');
  assert.equal(formatMemberSince('2026-12-23', NOW), 'Membro desde ontem');
  assert.equal(formatMemberSince('2026-12-20', NOW), 'Membro há 4 dias');
});

test('formatMemberSince handles weeks, months, and years', () => {
  assert.equal(formatMemberSince('2026-12-17', NOW), 'Membro há 1 semana');
  assert.equal(formatMemberSince('2026-12-10', NOW), 'Membro há 2 semanas');
  assert.equal(formatMemberSince('2026-11-20', NOW), 'Membro há 1 mês');
  assert.equal(formatMemberSince('2026-08-24', NOW), 'Membro há 4 meses');
  assert.equal(formatMemberSince('2025-12-24', NOW), 'Membro há 1 ano');
  assert.equal(formatMemberSince('2024-06-01', NOW), 'Membro há 2 anos');
});

test('formatMemberSince handles invalid and future dates safely', () => {
  assert.equal(formatMemberSince('', NOW), 'Membro recente');
  assert.equal(formatMemberSince('not-a-date', NOW), 'Membro recente');
  assert.equal(formatMemberSince('2027-01-01', NOW), 'Membro desde hoje');
});
