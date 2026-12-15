import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digest } from '../src/alerts.js';

const data = (validUntil) => ({
  visits: [],
  medicines: [{ id: 'm', name: 'Exemplina', strength: '5 mg', inUse: true, schedule: { kind: 'daily', breakfast: 1 }, atHome: null }],
  prescriptions: [{ id: 'p', items: [{ id: 'i', medicineId: 'm', packages: 2, collectedBefore: 0, validUntil, units: 30 }] }],
});

test('a due matter is counted and dated, and nothing is named', () => {
  const mail = digest([data('2030-01-20')], '2030-01-10', 14);
  assert.match(mail.subject, /^Gota: 1 assunto /);
  assert.match(mail.text, /Receitas quase a expirar: 1 \(desde 10\/01\/2030\)/);
  assert.doesNotMatch(mail.subject + mail.text, /Exemplina|5 mg/);
});

test('nothing due means no mail', () => {
  assert.equal(digest([data('2031-01-20')], '2030-01-10', 14), null);
  assert.equal(digest([], '2030-01-10', 14), null);
});
