// Every name and number here is invented.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actions, dose, forecast, isExpired, medicationEvents, needsRenewal, renewalTexts, packagesLeft, perDay, pharmacyRequest, pharmacyText, unitsAtHome, askedSchedule } from '../public/js/meds.js';

test('units per day follow the schedule', () => {
  assert.equal(perDay({ kind: 'daily', breakfast: 1, lunch: 0, snack: 0, dinner: 0.5, bedtime: 0 }), 1.5);
  assert.equal(perDay({ kind: 'weekly', amount: 7 }), 1);
  assert.equal(perDay({ kind: 'needed', amount: 2 }), 0);
});

test('doses are written with fractions', () => {
  assert.deepEqual([0.5, 1, 1.5, 0.25, 2, 0.2].map(dose), ['1/2', '1', '1 1/2', '1/4', '2', '0,2']);
});

test('packages left count what was collected before and on visits, and never go below zero', () => {
  const item = { id: 'a', packages: 6, collectedBefore: 1 };
  const visits = [{ items: [{ prescriptionId: 1, itemId: 'a', packages: 2 }, { prescriptionId: 2, itemId: 'a', packages: 9 }] }];
  assert.equal(packagesLeft(visits, 1, item), 3);
  assert.equal(packagesLeft(visits, 2, item), 0);
  assert.equal(isExpired({ validUntil: '2030-01-01' }, '2030-01-01'), false);
  assert.equal(isExpired({ validUntil: '2030-01-01' }, '2030-01-02'), true);
});

const medicine = {
  id: 1, name: 'Exemplamina', strength: '20 mg', inUse: true, unitsPerPackage: 30,
  schedule: { kind: 'daily', breakfast: 1, lunch: 0, snack: 0, dinner: 0, bedtime: 0 },
  atHome: { units: 10, on: '2030-01-01', recordedAt: '2030-01-01T10:00:00Z' },
};
const data = ({ packages = 3, validUntil = '2030-12-31', visits = [] } = {}) => ({
  medicines: [medicine],
  prescriptions: [{ id: 7, items: [{ id: 'a', medicineId: 1, packages, collectedBefore: 0, validUntil }] }],
  visits,
});
const visit = (date, packages = 1) => ({ date, recordedAt: `${date}T12:00:00Z`, items: [{ prescriptionId: 7, itemId: 'a', packages }] });

test('units at home fall each day, never below zero, and rise with visits after the count', () => {
  assert.equal(unitsAtHome(data(), medicine, '2030-01-05'), 6);
  assert.equal(unitsAtHome(data(), medicine, '2030-02-05'), 0);
  // Run out on the 11th, collected on the 21st: the empty days are not owed.
  assert.equal(unitsAtHome(data({ visits: [visit('2030-01-21')] }), medicine, '2030-01-25'), 26);
  // A visit before the count is already in the count.
  assert.equal(unitsAtHome(data({ visits: [visit('2029-12-20')] }), medicine, '2030-01-01'), 10);
});

test('the run-out date adds the packages still to collect', () => {
  const f = forecast(data(), medicine, '2030-01-01');
  assert.equal(f.homeUntil, '2030-01-11');
  assert.equal(f.runOut, '2030-04-11');
  assert.equal(f.usable, 3);
});

test('packages that would not be needed before expiring are not counted', () => {
  const f = forecast(data({ validUntil: '2030-01-31' }), medicine, '2030-01-01');
  assert.equal(f.runOut, '2030-02-10');
  assert.deepEqual(f.spare, [{ packages: 2, validUntil: '2030-01-31' }]);
});

test('actions come soonest first and warn the chosen days early', () => {
  const list = actions(data(), '2030-01-01', 7);
  assert.deepEqual(list.map((a) => [a.type, a.date]), [['pharmacy', '2030-01-04'], ['renew', '2030-04-04']]);
  const none = actions(data({ packages: 0 }), '2030-01-01', 7);
  assert.deepEqual(none.map((a) => [a.type, a.date]), [['renew', '2030-01-04']]);
  const unknown = actions({ ...data(), medicines: [{ ...medicine, atHome: null }] }, '2030-01-01', 7);
  assert.equal(unknown[0].type, 'count');
});

const twoPrescriptions = {
  medicines: [{ ...medicine, brand: 'Marca Inventada' }],
  prescriptions: [
    { id: 1, issuedOn: '2030-02-01', doctor: 'Dr. Exemplo', reason: 'Medicação habitual', number: '0000 0000 0000 0000 000', accessCode: '000000', optionCode: '0000',
      items: [{ id: 'a', medicineId: 1, packages: 4, collectedBefore: 0, validUntil: '2031-02-01' }] },
    { id: 2, issuedOn: '2030-01-05', doctor: 'Dra. Inventada', reason: '', number: '', accessCode: '', optionCode: '',
      items: [{ id: 'b', medicineId: 1, packages: 1, collectedBefore: 0, validUntil: '2030-06-01' }] },
  ],
  visits: [],
};

test('the pharmacy text takes from the prescription that expires first', () => {
  const { groups, warnings } = pharmacyRequest(twoPrescriptions, new Map([[1, 2]]), '2030-03-01', 2);
  assert.deepEqual(warnings, []);
  assert.equal(pharmacyText(groups, 'Maria Exemplo'), [
    'Maria Exemplo - 05/01/2030 - Dra. Inventada',
    '- 1x Exemplamina 20 mg (Marca Inventada)',
    '',
    'Maria Exemplo - 01/02/2030 - Dr. Exemplo - Medicação habitual',
    'Número de receita: 0000 0000 0000 0000 000',
    'Código de acesso e dispensa: 000000',
    'Código de direito de opção: 0000',
    '- 1x Exemplamina 20 mg (Marca Inventada)',
  ].join('\n'));
});

test('asking for more than is left, or than two months, is warned', () => {
  const { warnings } = pharmacyRequest(twoPrescriptions, new Map([[1, 9]]), '2030-03-01', 2);
  assert.deepEqual(warnings.map((w) => [w.type, w.count ?? w.months]), [['short', 4], ['over', 2]]);
});

test('a new prescription is asked for by doctor, and only when packages are running out', () => {
  assert.deepEqual(needsRenewal(data({ packages: 0 }), '2030-01-01', 14), [1]);
  assert.deepEqual(needsRenewal(data({ packages: 6 }), '2030-01-01', 14), []);
  const [request] = renewalTexts(twoPrescriptions, [1], 'Maria Exemplo');
  assert.equal(request.doctor, 'Dr. Exemplo');
  assert.match(request.text, /receita de Maria Exemplo:\n- Exemplamina 20 mg \(Marca Inventada\)\n/);
});

test('medication events are the starts, stops and dose changes, in order', () => {
  const events = medicationEvents([
    { name: 'Exemplamina', strength: '20 mg', startedOn: '2030-01-01', stoppedOn: null, changes: ['2030-01-01', '2030-03-01'] },
    { name: 'Inventazol', strength: '', startedOn: null, stoppedOn: '2030-02-01' },
  ]);
  assert.deepEqual(events.map((e) => [e.date, e.kind]), [['2030-01-01', 'started'], ['2030-02-01', 'stopped'], ['2030-03-01', 'changed']]);
});

test('a medicine with no time of day stays as needed unless a weekly or monthly amount is given (GOTA-58)', () => {
  assert.deepEqual(askedSchedule('needed', NaN), { kind: 'needed', amount: 0 });
  assert.deepEqual(askedSchedule('needed', 5), { kind: 'needed', amount: 0 });
  assert.deepEqual(askedSchedule('weekly', 1), { kind: 'weekly', amount: 1 });
  assert.deepEqual(askedSchedule('monthly', 0.5), { kind: 'monthly', amount: 0.5 });
  // Not answered, or not a number: null, so the page says so instead of sending it.
  assert.equal(askedSchedule('weekly', 0), null);
  assert.equal(askedSchedule('weekly', NaN), null);
  assert.equal(askedSchedule('monthly', -1), null);
  assert.equal(askedSchedule('daily', 1), null);
});
