import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendar } from '../public/js/ics.js';

const action = (type, date, name, until = date) => ({ type, date, until, medicine: { name, strength: '20 mg' } });
const make = (actions, names = false) => calendar({
  actions, names, person: { id: 3, name: 'Maria, Exemplo' }, today: '2030-01-10',
  stamp: '2030-01-10T08:30:00.000Z', summary: (type) => ({ pharmacy: 'farmácia', renew: 'receita', expiring: 'expira' })[type],
});

test('one all-day entry per day and kind, without medicine names', () => {
  const { text, count } = make([action('pharmacy', '2030-02-01', 'Exemplamina'), action('pharmacy', '2030-02-01', 'Inventazol')]);
  assert.equal(count, 1);
  assert.match(text, /DTSTART;VALUE=DATE:20300201\r\nDTEND;VALUE=DATE:20300202/);
  assert.match(text, /SUMMARY:Gota: farmácia \(Maria\\, Exemplo\)/);
  assert.ok(!text.includes('Exemplamina'));
});

test('names are written when asked, past dates move to today and long lines are folded', () => {
  const many = Array.from({ length: 6 }, (_, i) => action('renew', '2030-01-01', `Medicamento Inventado ${i}`));
  const { text } = make(many, true);
  assert.match(text, /DTSTART;VALUE=DATE:20300110/);
  assert.ok(text.replaceAll('\r\n ', '').includes('Medicamento Inventado 5'));
  for (const line of text.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75);
});

test('counting units is not a calendar date', () => {
  assert.equal(make([action('count', '2030-01-10', 'Exemplamina')]).count, 0);
});
