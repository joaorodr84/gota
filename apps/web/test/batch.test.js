import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NEW, choiceFor, groupReports, patientOf, statusOf } from '../public/js/batch.js';

// Every name and number here is invented.
const item = (patient = {}, over = {}) => ({
  report: {
    patient: { name: 'Pessoa Exemplo', birthDate: null, beneficiaryNumber: null, ...patient },
    suggestedPersonId: null, savedFor: [], warnings: [], collectedOn: '2020-01-01', ...over,
  },
});

test('one patient is one group, however each lab writes the name and number', () => {
  const groups = groupReports([
    item({ name: 'PESSOA  EXÉMPLO' }),
    item({ beneficiaryNumber: '000000001' }),
    item({ name: 'P. Exemplo', beneficiaryNumber: '000000001', birthDate: '1990-01-01' }),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(patientOf(groups[0]).birthDate, '1990-01-01');
});

test('the same name with another number or birth date is someone else', () => {
  assert.equal(groupReports([item({ beneficiaryNumber: '1' }), item(), item({ beneficiaryNumber: '2' })]).length, 2);
  assert.equal(groupReports([item({ birthDate: '1960-01-01' }), item({ birthDate: '1990-01-01' })]).length, 2);
});

test('reports that name nobody are not put together', () => {
  assert.equal(groupReports([item({ name: null }), item({ name: null })]).length, 2);
});

test('the group goes to a known person, or to a new one', () => {
  assert.equal(choiceFor([item()], []), NEW);
  assert.equal(choiceFor([item({ name: null })], []), '');
  assert.equal(choiceFor([item()], [{ id: 3, name: 'pessoa exemplo', birthDate: null, beneficiaryNumber: null }]), 3);
  assert.equal(choiceFor([item(), item({}, { suggestedPersonId: 4 })], []), 4);
});

test('a file added later follows the person already chosen or saved to', () => {
  assert.equal(choiceFor([{ ...item(), choice: 5 }, item()], []), 5);
  assert.equal(choiceFor([item(), { ...item(), savedTo: 6 }], []), 6);
});

test('only clean, new, dated reports are ready', () => {
  assert.equal(statusOf(item(), 1), 'ready');
  assert.equal(statusOf(item({}, { warnings: ['x'] }), 1), 'warnings');
  assert.equal(statusOf(item({}, { savedFor: [1] }), 1), 'already');
  assert.equal(statusOf(item({}, { collectedOn: null }), 1), 'noDate');
  assert.equal(statusOf({ ...item(), savedTo: 1 }, 1), 'saved');
});
