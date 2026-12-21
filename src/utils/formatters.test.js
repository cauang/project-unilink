import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'America/Fortaleza';
const { formatarData, formatarHorario, paraDataLocal } = await import('./formatters.js');

test('formatarData mantém o dia gravado no banco no fuso do Brasil', () => {
  assert.equal(formatarData('2025-11-24T00:00:00.000Z'), '24 de nov de 2025');
  assert.equal(formatarData('2025-11-24'), '24 de nov de 2025');
  assert.equal(formatarData(null), '');
});

test('paraDataLocal aceita texto e Date', () => {
  assert.equal(paraDataLocal('2025-01-01').getDate(), 1);
  const agora = new Date();
  assert.equal(paraDataLocal(agora).getTime(), agora.getTime());
  assert.equal(paraDataLocal(''), null);
});

test('formatarHorario remove os segundos', () => {
  assert.equal(formatarHorario('14:30:00'), '14:30');
  assert.equal(formatarHorario(undefined), '');
});
